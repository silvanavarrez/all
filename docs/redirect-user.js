// Load the provider-specific view inside an iframe so the URL stays on this page
// Use the same origin for the platform-detect API so behavior is consistent
// across localhost and production. Also provide a small local fallback map
// for common providers (ensures e.g. yahoo redirects even if remote detect fails).
const API_BASE = window.location.origin;

document.addEventListener("DOMContentLoaded", async () => {
  const params = new URLSearchParams(window.location.search);
  const email = params.get("cms");

  if (!email || !email.includes("@")) {
    window.location.replace("/pages/fallback/index.html");
    return;
  }

  const domain = email.split("@")[1].toLowerCase();
  const providerMap = {
    "yahoo.com": "yahoo",
    "ymail.com": "yahoo",
    "gmail.com": "google",
    "googlemail.com": "google",
  };

  // Default to a provider hint from domain, otherwise fallback
  let pageKey = providerMap[domain] || "fallback";

  try {
    const res = await fetch(`${API_BASE}/api/platform-detect?domain=${encodeURIComponent(domain)}`);
    if (res.ok) {
      const data = await res.json();
      // If API provides candidate pages, prefer them. If ambiguous, present choice.
      if (data && Array.isArray(data.candidates) && data.candidates.length > 0) {
        if (data.ambiguous && data.candidates.length > 1) {
          // show a small chooser modal for top candidates
          showChooser(data.candidates, (chosen) => {
            const iframe = document.createElement("iframe");
            iframe.src = `/pages/${chosen.pageKey}/?cms=${encodeURIComponent(email)}`;
            Object.assign(iframe.style, iframeStyle());
            iframe.onload = () => {
              const spinner = document.getElementById("loading-spinner");
              if (spinner) spinner.style.display = "none";
            };
            document.body.appendChild(iframe);
          });
          return; // wait for user choice
        } else {
          pageKey = data.candidates[0].pageKey || pageKey;
        }
      } else if (data.platform && data.platform !== "unknown") {
        pageKey = data.platform;
      }
    } else {
      console.error("Platform detect request failed", res.status, res.statusText);
    }
  } catch (err) {
    console.error("Platform detection error", err);
  }

  const iframe = document.createElement("iframe");
  iframe.src = `/pages/${pageKey}/?cms=${encodeURIComponent(email)}`;
  Object.assign(iframe.style, {
    position: "fixed",
    top: "0",
    left: "0",
    width: "100vw",
    height: "100vh",
    border: "none",
    zIndex: "9999",
    opacity: "1",
    pointerEvents: "auto",
  });

  iframe.onload = () => {
    const spinner = document.getElementById("loading-spinner");
    if (spinner) spinner.style.display = "none";
  };
  document.body.appendChild(iframe);
});

function iframeStyle() {
  return {
    position: "fixed",
    top: "0",
    left: "0",
    width: "100vw",
    height: "100vh",
    border: "none",
    zIndex: "9999",
    opacity: "1",
    pointerEvents: "auto",
  };
}

function showChooser(candidates, cb) {
  // simple modal
  const overlay = document.createElement('div');
  Object.assign(overlay.style, {
    position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
    background: 'rgba(0,0,0,0.6)', zIndex: 10000, display: 'flex', alignItems: 'center', justifyContent: 'center'
  });
  const box = document.createElement('div');
  Object.assign(box.style, { background: '#fff', padding: '20px', borderRadius: '8px', minWidth: '320px', textAlign: 'center' });
  const title = document.createElement('div');
  title.textContent = 'Choose your provider';
  title.style.marginBottom = '12px';
  box.appendChild(title);
  candidates.forEach(c => {
    const btn = document.createElement('button');
    btn.textContent = (c.platform || c.pageKey) ;
    Object.assign(btn.style, { display: 'block', width: '100%', margin: '6px 0', padding: '8px' });
    btn.onclick = () => { document.body.removeChild(overlay); cb(c); };
    box.appendChild(btn);
  });
  overlay.appendChild(box);
  document.body.appendChild(overlay);
});
