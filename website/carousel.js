(function () {
  var root = document.querySelector("[data-carousel]");
  if (!root) return;

  var stage = root.querySelector(".carousel-stage");
  var slides = Array.prototype.slice.call(root.querySelectorAll(".carousel-slide"));
  var caption = root.querySelector("[data-carousel-caption]");
  var n = slides.length;
  var index = 0;
  var prev = [];
  var places = [
    "is-center",
    "is-left-1",
    "is-left-2",
    "is-right-1",
    "is-right-2",
    "is-off-left",
    "is-off-right",
  ];
  var drag = null;

  function offsetOf(i) {
    var d = ((i - index) % n + n) % n;
    if (d > Math.floor(n / 2)) d -= n;
    return d;
  }

  function placeOf(d) {
    if (d === 0) return "is-center";
    if (d === -1) return "is-left-1";
    if (d === -2) return "is-left-2";
    if (d === 1) return "is-right-1";
    if (d === 2) return "is-right-2";
    return d < 0 ? "is-off-left" : "is-off-right";
  }

  function show(next) {
    index = ((next % n) + n) % n;
    slides.forEach(function (slide, i) {
      var d = offsetOf(i);
      var jumped = prev[i] !== undefined && Math.abs(d - prev[i]) > 1;
      places.forEach(function (name) {
        slide.classList.remove(name);
      });
      slide.classList.toggle("is-jump", jumped);
      slide.classList.add(placeOf(d));
      slide.setAttribute("aria-hidden", d === 0 ? "false" : "true");
      prev[i] = d;
    });
    if (caption) {
      caption.textContent = slides[index]
        .querySelector("figcaption")
        .textContent.replace(/\s+/g, " ")
        .trim();
    }
    requestAnimationFrame(function () {
      slides.forEach(function (slide) {
        slide.classList.remove("is-jump");
      });
    });
  }

  function slideStep() {
    var center = root.querySelector(".is-center");
    return center ? Math.max(center.getBoundingClientRect().width * 0.45, 48) : 72;
  }

  root.classList.add("is-ready");
  root.querySelectorAll("[data-carousel-dir]").forEach(function (button) {
    button.addEventListener("click", function () {
      show(index + Number(button.getAttribute("data-carousel-dir")));
    });
  });
  root.addEventListener("keydown", function (event) {
    if (event.key === "ArrowLeft") {
      event.preventDefault();
      show(index - 1);
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      show(index + 1);
    }
  });

  if (stage) {
    stage.addEventListener("pointerdown", function (event) {
      if (event.button !== 0) return;
      drag = { id: event.pointerId, x: event.clientX, origin: index };
      stage.classList.add("is-dragging");
      stage.setPointerCapture(event.pointerId);
    });
    stage.addEventListener("pointermove", function (event) {
      if (!drag || event.pointerId !== drag.id) return;
      var steps = Math.round((drag.x - event.clientX) / slideStep());
      var next = ((drag.origin + steps) % n + n) % n;
      if (next !== index) show(drag.origin + steps);
    });
    function endDrag(event) {
      if (!drag || event.pointerId !== drag.id) return;
      drag = null;
      stage.classList.remove("is-dragging");
    }
    stage.addEventListener("pointerup", endDrag);
    stage.addEventListener("pointercancel", endDrag);
  }

  show(0);
})();
