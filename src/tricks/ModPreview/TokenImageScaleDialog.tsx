import { useEffect, useRef, useState } from "react";
import { useLocalization } from "../../LocalizationProvider";
import { lockPageScroll } from "../scroll-lock";
import { evaluateDimension } from "./arithmetic";
import { imageScaleFields, updateImageScaleFields, scaleFieldDimension, type ScaleField, type ImageSize } from "./image-scale-fields";

type Props = { size: ImageSize | null; imageSize: ImageSize; error?: string; onApply: (value: number) => void; onClose: () => void };

export default function TokenImageScaleDialog(props: Props) {
  const { t } = useLocalization();
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const node = dialog.current!;
    node.showModal();
    const unlock = lockPageScroll(node);
    return () => { unlock(); node.close(); };
  }, []);
  return <dialog ref={dialog} className="mp-scale-dialog" aria-labelledby="mp-scale-title" aria-describedby="mp-scale-help" onClose={props.onClose}>
    <h2 id="mp-scale-title">{t("mpSetTokenImagesScale")}</h2>
    <p id="mp-scale-help" className="mp-note">{t("mpImageScaleHelp")}</p>
    <ScaleForm {...props} />
  </dialog>;
}

function ScaleForm({ size, imageSize, error, onApply, onClose }: Props) {
  const { t, locale } = useLocalization();
  const [fields, setFields] = useState(() => imageScaleFields(imageSize));
  const [keepProportions, setKeepProportions] = useState(false);
  const [activeField, setActiveField] = useState<ScaleField>("widthMm");
  const value = scaleFieldDimension(activeField, fields[activeField]);
  const axis = activeField.startsWith("width") ? "width" : "height";
  const percent = value === null || !size ? null : value / size[axis] * 100;
  const valid = percent !== null && Number.isFinite(percent) && percent > 0 && Object.values(fields).every(field => evaluateDimension(field) !== null);
  return <form onSubmit={event => { event.preventDefault(); if (valid) { onApply(percent!); onClose(); } }}>
      <label className="mp-keep-proportions"><input type="checkbox" checked={keepProportions} onChange={event => setKeepProportions(event.target.checked)} />{t("mpKeepProportions")}</label>
      <div className="mp-settings">
        {([ ["widthMm", "mpWidthMm"], ["heightMm", "mpHeightMm"], ["widthInch", "mpWidthInch"], ["heightInch", "mpHeightInch"] ] as const).map(([key, label]) => <label key={key}>{t(label)}
          <div className="mp-scale-field"><input type="text" autoComplete="off" spellCheck={false} value={fields[key]} aria-invalid={evaluateDimension(fields[key]) === null} onInput={event => {
            const draft = event.currentTarget.value;
            setActiveField(key);
            setFields(current => updateImageScaleFields(current, key, draft, imageSize, keepProportions));
          }} onChange={event => {
            const draft = event.currentTarget.value;
            setActiveField(key);
            setFields(current => updateImageScaleFields(current, key, draft, imageSize, keepProportions));
          }} /><button type="button" aria-label={t.text("mpEvaluateExpression")} disabled={evaluateDimension(fields[key]) === null} onClick={() => {
            const value = evaluateDimension(fields[key]);
            if (value === null) return;
            const result = String(Number(value.toPrecision(12)));
            setActiveField(key);
            setFields(current => updateImageScaleFields(current, key, result, imageSize, keepProportions));
          }}>=</button></div>
        </label>)}
      </div>
      {size && <p className="mp-note">{t("mpImageScaleReference", { width: size.width.toLocaleString(locale, { maximumFractionDigits: 3 }), height: size.height.toLocaleString(locale, { maximumFractionDigits: 3 }) })}</p>}
      <p role="status">{!size ? t(error || "mpOfflineCalculating") : valid ? `${t.text("mpTokenScalePercent")}: ${percent!.toLocaleString(locale, { maximumFractionDigits: 3 })}%` : t("mpImageScaleInvalid")}</p>
      <div className="mp-preview-actions">
        <button type="button" onClick={onClose}>{t("mpScaleCancel")}</button>
        <button type="submit" disabled={!valid}>{t("mpScaleApply")}</button>
      </div>
    </form>;
}
