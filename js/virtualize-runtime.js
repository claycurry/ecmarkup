'use strict';
(function() {
  function buildAnchorIndex(elements) {
    var index = new Map();
    for (var i = 0; i < elements.length; i++) {
      if (elements[i].id) {
        index.set(elements[i].id, i);
      }
    }
    return index;
  }

  function buildSortedByY(elements) {
    var indices = [];
    for (var i = 0; i < elements.length; i++) {
      indices.push(i);
    }
    indices.sort(function(a, b) {
      return elements[a].y - elements[b].y;
    });
    return indices;
  }

  function queryRange(elements, sortedByY, top, bottom) {
    var lo = 0, hi = sortedByY.length;
    while (lo < hi) {
      var mid = (lo + hi) >>> 1;
      var el = elements[sortedByY[mid]];
      if (el.y + el.height <= top) {
        lo = mid + 1;
      } else {
        hi = mid;
      }
    }
    var result = [];
    for (var i = lo; i < sortedByY.length; i++) {
      if (elements[sortedByY[i]].y > bottom) break;
      result.push(sortedByY[i]);
    }
    return result;
  }

  function buildElementPool(liveContainer, sourceContainer, elements) {
    var pool = [];
    pool.push(liveContainer);
    var walkChildren = function(sourceEl) {
      for (var i = 0; i < sourceEl.children.length; i++) {
        pool.push(sourceEl.children[i]);
        walkChildren(sourceEl.children[i]);
      }
    };
    walkChildren(sourceContainer);
    return pool;
  }

  function activate(data) {
    var container = document.getElementById('spec-container');
    if (!container) return;

    var elements = data.elements;
    var anchorIndex = buildAnchorIndex(elements);
    var sortedByY = buildSortedByY(elements);

    var parser = new DOMParser();
    var doc = parser.parseFromString(data.html, 'text/html');
    var sourceContainer = doc.getElementById('spec-container');
    if (!sourceContainer) return;

    var elementPool = buildElementPool(container, sourceContainer, elements);
    var mountedSet = new Set([0]);
    var spacerMap = new Map();

    function getAncestorChain(idx) {
      var chain = [];
      var cur = idx;
      while (cur !== null) {
        chain.push(cur);
        cur = elements[cur].parent;
      }
      return chain;
    }

    function findInsertionRef(parentIdx, childIdx) {
      var siblings = elements[parentIdx].children;
      var myPos = siblings.indexOf(childIdx);
      var parentEl = parentIdx === 0 ? container : elementPool[parentIdx];
      for (var s = myPos + 1; s < siblings.length; s++) {
        var sibIdx = siblings[s];
        var spacer = spacerMap.get(sibIdx);
        if (spacer && spacer.parentNode === parentEl) return spacer;
        var sibEl = elementPool[sibIdx];
        if (mountedSet.has(sibIdx) && sibEl.parentNode === parentEl) return sibEl;
      }
      return null;
    }

    function insertAtPosition(parentEl, el, parentIdx, childIdx) {
      var ref = findInsertionRef(parentIdx, childIdx);
      if (ref) {
        parentEl.insertBefore(el, ref);
      } else {
        parentEl.appendChild(el);
      }
    }

    function mountElement(idx) {
      if (mountedSet.has(idx)) return;
      var chain = getAncestorChain(idx);
      for (var c = chain.length - 1; c >= 0; c--) {
        var i = chain[c];
        if (mountedSet.has(i)) continue;
        var el = elementPool[i];
        var parentIdx = elements[i].parent;
        var parentEl = parentIdx === null ? container : elementPool[parentIdx];
        var spacer = spacerMap.get(i);
        if (spacer) {
          parentEl.replaceChild(el, spacer);
          spacerMap.delete(i);
        } else if (parentIdx !== null) {
          insertAtPosition(parentEl, el, parentIdx, i);
        }
        mountedSet.add(i);
      }
    }

    function unmountElement(idx) {
      if (!mountedSet.has(idx)) return;
      if (idx === 0) return;
      var el = elementPool[idx];
      if (!el.parentNode) return;
      var spacer = document.createElement('div');
      spacer.style.height = elements[idx].height + 'px';
      el.parentNode.replaceChild(spacer, el);
      spacerMap.set(idx, spacer);
      mountedSet.delete(idx);
    }

    function updateVisibleSet() {
      var scrollY = window.scrollY;
      var viewportHeight = window.innerHeight;
      var overscan = viewportHeight * 0.75;
      var queryTop = Math.max(0, scrollY - overscan);
      var queryBottom = scrollY + viewportHeight + overscan;

      var rawVisible = queryRange(elements, sortedByY, queryTop, queryBottom);

      var newVisible = new Set();
      for (var r = 0; r < rawVisible.length; r++) {
        var chain = getAncestorChain(rawVisible[r]);
        for (var c = 0; c < chain.length; c++) {
          newVisible.add(chain[c]);
        }
      }

      var toUnmount = [];
      mountedSet.forEach(function(idx) {
        if (!newVisible.has(idx)) toUnmount.push(idx);
      });
      for (var u = 0; u < toUnmount.length; u++) {
        unmountElement(toUnmount[u]);
      }

      newVisible.forEach(function(idx) {
        mountElement(idx);
      });

      ensureSpacersForUnmountedChildren();
    }

    function ensureSpacersForUnmountedChildren() {
      mountedSet.forEach(function(idx) {
        var childIds = elements[idx].children;
        var parentEl = idx === 0 ? container : elementPool[idx];
        for (var c = 0; c < childIds.length; c++) {
          var childIdx = childIds[c];
          if (!mountedSet.has(childIdx) && !spacerMap.has(childIdx)) {
            var spacer = document.createElement('div');
            spacer.style.height = elements[childIdx].height + 'px';
            insertAtPosition(parentEl, spacer, idx, childIdx);
            spacerMap.set(childIdx, spacer);
          }
        }
      });
    }

    var rafPending = false;
    function onScroll() {
      if (rafPending) return;
      rafPending = true;
      requestAnimationFrame(function() {
        rafPending = false;
        updateVisibleSet();
      });
    }

    var engine = {
      elements: elements,
      anchorIndex: anchorIndex,
      sortedByY: sortedByY,
      queryRange: function(top, bottom) {
        return queryRange(elements, sortedByY, top, bottom);
      },
      mountedSet: mountedSet,
      spacerMap: spacerMap,
      updateVisibleSet: updateVisibleSet
    };

    function navigateToAnchor(hash) {
      if (!hash) return;
      var id = hash.replace(/^#/, '');
      var idx = anchorIndex.get(id);
      if (idx === undefined) return;
      var el = elements[idx];
      var viewportHeight = window.innerHeight;
      var mountTop = Math.max(0, el.y - viewportHeight);
      var mountBottom = el.y + el.height + viewportHeight;
      var toMount = queryRange(elements, sortedByY, mountTop, mountBottom);
      for (var i = 0; i < toMount.length; i++) {
        mountElement(toMount[i]);
      }
      ensureSpacersForUnmountedChildren();
      var target = document.getElementById(id);
      if (target) {
        target.scrollIntoView();
      }
    }

    function onHashChange() {
      navigateToAnchor(window.location.hash);
      updateVisibleSet();
    }

    engine.navigateToAnchor = navigateToAnchor;

    window.__VIRTUALIZE_ENGINE__ = engine;

    if (window.location.hash) {
      navigateToAnchor(window.location.hash);
    }
    updateVisibleSet();
    container.classList.add('virtualized');

    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    window.addEventListener('hashchange', onHashChange);
  }

  if (window.__SPEC_LAYOUT__) {
    activate(window.__SPEC_LAYOUT__);
  } else {
    var check = setInterval(function() {
      if (window.__SPEC_LAYOUT__) {
        clearInterval(check);
        activate(window.__SPEC_LAYOUT__);
      }
    }, 16);
  }
})();
