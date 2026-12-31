(function () {
  var match = window.location.pathname.match(/^\/add\/([1-9]\d{0,17})\/?$/);
  var openApp = document.getElementById("openApp");
  var badLink = document.getElementById("badLink");
  var copy = document.getElementById("addCopy");

  if (!match) {
    openApp.hidden = true;
    copy.hidden = true;
    badLink.hidden = false;
    return;
  }

  openApp.href = "socialcalendar://add/" + match[1];
})();
