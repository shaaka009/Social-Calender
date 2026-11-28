(function () {
  var API = "https://api.join-social.com/api/password-reset";
  var params = new URLSearchParams(window.location.search);
  var uid = params.get("uid");
  var token = params.get("token");

  if (!uid || !token) {
    var match = window.location.pathname.match(
      /^\/reset-password\/([^/]+)\/([^/]+)\/?$/
    );
    if (match) {
      uid = decodeURIComponent(match[1]);
      token = decodeURIComponent(match[2]);
    }
  }

  var formCard = document.getElementById("formCard");
  var doneCard = document.getElementById("doneCard");
  var badLinkCard = document.getElementById("badLinkCard");
  var openApp = document.getElementById("openApp");
  var statusEl = document.getElementById("status");
  var submitBtn = document.getElementById("submitBtn");

  if (!uid || !token) {
    formCard.hidden = true;
    badLinkCard.hidden = false;
    return;
  }

  openApp.href =
    "socialcalendar://reset-password/" +
    encodeURIComponent(uid) +
    "/" +
    encodeURIComponent(token);

  document.getElementById("resetForm").addEventListener("submit", async function (e) {
    e.preventDefault();
    statusEl.textContent = "";
    statusEl.className = "status";

    var password = document.getElementById("password").value;
    var confirm = document.getElementById("confirm").value;
    if (password !== confirm) {
      statusEl.textContent = "Passwords do not match.";
      statusEl.className = "status error";
      return;
    }

    submitBtn.disabled = true;
    submitBtn.textContent = "Updating…";
    try {
      var res = await fetch(
        API +
          "/" +
          encodeURIComponent(uid) +
          "/" +
          encodeURIComponent(token) +
          "/",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ password: password }),
        }
      );
      var raw = await res.text();
      var data = {};
      try {
        data = raw ? JSON.parse(raw) : {};
      } catch (_) {}
      if (!res.ok) {
        throw new Error(data.message || "Could not reset password.");
      }
      formCard.hidden = true;
      doneCard.hidden = false;
    } catch (err) {
      statusEl.textContent = err.message || "Something went wrong.";
      statusEl.className = "status error";
      submitBtn.disabled = false;
      submitBtn.textContent = "Update password";
    }
  });
})();
