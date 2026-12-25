/* Nate's Box — cartridge rack behaviour.
   Everything here is enhancement. Each cartridge is a real anchor, so the page
   works with JavaScript disabled or still loading. */

(function () {
  "use strict";

  var root = document.documentElement;
  root.classList.add("js");

  var rack = document.querySelector(".rack__slots");
  var carts = Array.prototype.slice.call(document.querySelectorAll(".cart"));
  var reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

  /* Seat the cartridges once styles have settled. */
  requestAnimationFrame(function () {
    if (rack) rack.classList.add("is-ready");
  });

  /* Push the cartridge down into its slot, then navigate. */
  function launch(cart) {
    var href = cart.getAttribute("href");
    if (!href) return;

    if (reduceMotion.matches) {
      window.location.assign(href);
      return;
    }

    cart.classList.add("is-inserting");
    window.setTimeout(function () {
      window.location.assign(href);
    }, 190);
  }

  carts.forEach(function (cart) {
    cart.addEventListener("click", function (event) {
      /* Leave modified clicks alone so open-in-new-tab keeps working. */
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      ) {
        return;
      }

      event.preventDefault();
      launch(cart);
    });
  });

  /* Number keys 1-5 drop straight into a game. */
  document.addEventListener("keydown", function (event) {
    if (event.metaKey || event.ctrlKey || event.altKey) return;

    var target = event.target;
    if (target && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))) {
      return;
    }

    var cart = document.querySelector('.cart[data-launch="' + event.key + '"]');
    if (!cart) return;

    event.preventDefault();
    cart.focus({ preventScroll: false });
    launch(cart);
  });
})();
