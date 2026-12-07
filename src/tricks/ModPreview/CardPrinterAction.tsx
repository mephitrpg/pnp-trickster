import { useRef, useState } from "react";
import { Button } from "../../components/Button/Button";
import { useLocalization } from "../../LocalizationProvider";
import { sendTrickMessage } from "../../trick-messages";

export default function CardPrinterAction({ file, columns, rows }: { file: File; columns: number; rows: number }) {
  const { t } = useLocalization();
  const dialog = useRef<HTMLDialogElement>(null);
  const [sent, setSent] = useState(false);
  function send(side: "front" | "back") {
    sendTrickMessage("card-printer", { type: "add-image", payload: { file, side, columns, rows } });
    dialog.current?.close();
    setSent(true);
  }
  return <>
    <Button size="small" variant="secondary" onClick={() => dialog.current?.showModal()}>{t("mpAddToCardPrinter")}</Button>
    {sent && <span role="status">{t("mpCardPrinterQueued")}</span>}
    <dialog ref={dialog} className="mp-card-printer-dialog" aria-labelledby="mp-card-printer-title" onClick={event => { if (event.target === event.currentTarget) event.currentTarget.close(); }}>
      <h2 id="mp-card-printer-title">{t("mpCardPrinterChoice")}</h2>
      <div className="mp-card-printer-choices">
        <Button size="small" variant="secondary" onClick={() => dialog.current?.close()}>{t("mpCardPrinterCancel")}</Button>
        <Button size="small" onClick={() => send("back")}>{t("mpCardPrinterBack")}</Button>
        <Button size="small" onClick={() => send("front")}>{t("mpCardPrinterFront")}</Button>
      </div>
    </dialog>
  </>;
}
