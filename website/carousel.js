(function () {
  var root = document.querySelector("[data-carousel]");
  if (!root) return;

  var slides = Array.prototype.slice.call(root.querySelectorAll(".carousel-slide"));
  var status = root.querySelector("[data-carousel-status]");
  var index = 0;

  function show(next) {
    index = (next + slides.length) % slides.length;
    slides.forEach(function (slide, i) {
      slide.hidden = i !== index;
    });
    if (status) status.textContent = index + 1 + " of " + slides.length;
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
  show(0);
})();
