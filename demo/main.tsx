import { createRoot } from "react-dom/client";
import { I18nProvider } from "../src/lib/i18n";
import { ReviewDesk } from "../src/demo/ReviewDesk";
import { readSample } from "../src/demo/sample";
import "../src/styles.css";

createRoot(document.getElementById("root")!).render(
  <I18nProvider>
    <ReviewDesk sample={readSample()} />
  </I18nProvider>,
);
