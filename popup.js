document.getElementById("opts").addEventListener("click", () => chrome.runtime.openOptionsPage());
document.getElementById("gmail").addEventListener("click", () => chrome.tabs.create({ url: "https://mail.google.com" }));
