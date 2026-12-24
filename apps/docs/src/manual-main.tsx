/** The script of the landing page and of the manual. The text is in the HTML; this adds the header and the copy buttons. */
import { render } from "preact";
import { SiteHeader } from "./components/SiteChrome.mochi";
import { initColorScheme } from "./lib/color-scheme.mochi";

initColorScheme();

const header = document.getElementById("site-header");
if (header) {
  header.textContent = "";
  header.className = "contents";
  render(<SiteHeader current={header.dataset.current ?? ""} wide={false} />, header);
}

const addCopyButton = (sample: Element): void => {
  const code = sample.querySelector("code")?.textContent ?? "";
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = "Copy";
  button.className = "py-2 text-fur-deep underline-offset-4 hover:underline";
  button.addEventListener("click", async () => {
    try {
      // `clipboard` is missing on a page without https.
      await navigator.clipboard.writeText(code);
      button.textContent = "Copied";
    } catch {
      button.textContent = "Copy failed";
    }
    setTimeout(() => {
      button.textContent = "Copy";
    }, 1500);
  });
  sample.querySelector("[data-actions]")?.append(button);
};
document.querySelectorAll(".manual-sample").forEach(addCopyButton);
