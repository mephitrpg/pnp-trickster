import { useLocalization } from "../../LocalizationProvider";
import { ImageThumbnail } from "./ImagePreview";
import { DimensionInput } from "./TokenDimensions";

export default function ScaleReference({ reference, imageScalePercent, value, onChange }: {
  reference?: { name: string; file?: File; guids?: string[] };
  imageScalePercent: number;
  value: number;
  onChange: (value: number) => void;
}) {
  const { t, locale } = useLocalization();
  const thumbnailHelp = reference ? t.text("mpApplyReferenceScale", { percent: imageScalePercent.toLocaleString(locale, { maximumFractionDigits: 3 }) }) : t.text("mpScaleReferenceChoose");
  return <div className="mp-scale-reference">
    <h3>{t("mpReferenceImage")}</h3>
    <div className="mp-scale-reference-controls">
      <button type="button" className="mp-scale-reference-thumb" disabled={!reference} onClick={() => onChange(imageScalePercent)} aria-label={thumbnailHelp} title={thumbnailHelp}>
        {reference?.file ? <ImageThumbnail key={reference.file.webkitRelativePath || reference.file.name} file={reference.file} /> : <span aria-hidden="true">▧</span>}
      </button>
      <div className="mp-scale-reference-value">
        <strong>{reference?.name || t("mpNoScaleReference")}</strong>
        {!!reference?.guids?.length && <small>{t("mpGuid")}: {reference.guids.join(", ")}</small>}
        <label>{t("mpTokenScalePercent")}<DimensionInput value={value} label={t.text("mpTokenScalePercent")} onChange={onChange} stepper /></label>
      </div>
    </div>
    <p>{t("mpScaleReferenceHelp")}</p>
    {!reference && <p className="mp-scale-reference-hint">{t("mpScaleReferenceChoose")}</p>}
  </div>;
}
