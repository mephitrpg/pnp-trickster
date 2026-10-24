import { Fragment, useState } from "react";
import { useLocalization } from "../../LocalizationProvider.js";
import { boardThemes } from "./themes.js";

const specialBoards = [
  { key: "9mm", name: "Nine Man's Morris", color: true },
  { key: "9mmd", name: "Nine Man's Morris with diagonals" },
  { key: "backgammon", name: "Backgammon" },
  { key: "cant-stop", name: "Can't Stop" },
  { key: "chinese-checkers", name: "Chinese Checkers / Sternhalma", bw: false, color: true },
  { key: "halma", name: "Halma" },
  { key: "hex", name: "Hex", color: true },
  { key: "quarto", name: "Quarto!", bw: false, color: true },
  { key: "shobu", name: "Shobu", color: true },
];

export default function BoardMarkup() {
  const { t } = useLocalization();
  const [specialBoardsExpanded, setSpecialBoardsExpanded] = useState(false);
  return (
    <div id={"main-grid"}>
      <div className={"main-controls"}>
        <div className={"workspace-header-row"}>
          <span className={"eyebrow"}>
            {t("BOARD GENERATOR")}
          </span>
          <label className={"workspace-view-selector"}>
            {t("View")}
            <select id={"workspace-view"}>
              <option value={"two-columns"}>
                {t("Two columns")}
              </option>
              <option value={"single-column"}>
                {t("One column")}
              </option>
            </select>
          </label>
        </div>
        <h1>
          {t("Printable Game Board Generator")}
        </h1>
        <p>
          {t("The main purpose of this tool is to generate and print paper abstract games' boards on one A3 or two A4 sheets. Other paper formats are supported.")}
        </p>
        <div id={"ui"} className={"ui"}>
          <h3>
            {t("Board")}
          </h3>
          <div>
            <div>
              {t("Cell shape")}
            </div>
            <div>
              <label>
                <input type={"radio"} name={"config-cell-shape"} defaultValue={"square"} defaultChecked />
                {t("Square")}
              </label>
              <label>
                <input type={"radio"} name={"config-cell-shape"} defaultValue={"hexagon"} />
                {t("Hexagon")}
              </label>
            </div>
          </div>
          <div id={"config-hex-orientation-row"}>
            <div>
              {t("Hexagon top")}
            </div>
            <div>
              <label>
                <input type={"radio"} name={"config-hex-orientation"} defaultValue={"vertex"} defaultChecked />
                {t("Vertex")}
              </label>
              <label>
                <input type={"radio"} name={"config-hex-orientation"} defaultValue={"side"} />
                {t("Side")}
              </label>
            </div>
          </div>
          <div>
            <div>
              {t("Board size")}
            </div>
            <div>
              <select name={"config-size-mode"} defaultValue="side">
                <option value={"side"}>
                  {t("1 side")}
                </option>
                <option value={"grid"}>
                  {t("2 sides")}
                </option>
                <option value={"depth"}>
                  {t("3 sides")}
                </option>
              </select>
              {t("🡒")}
              <span className={"config-size-dimension"}>
                <input type={"number"} id={"config-cells-per-side"} name={"config-cells-per-side"} defaultValue={""} min={"1"} />
              </span>
              <span className={"config-size-separator"}>
                {t("×")}
              </span>
              <span className={"config-size-dimension"}>
                <input type={"number"} id={"config-size-rows"} name={"config-size"} defaultValue={""} min={"1"} />
              </span>
              <span className={"config-size-separator"}>
                {t("×")}
              </span>
              <span className={"config-size-dimension"}>
                <input type={"number"} id={"config-size-third"} name={"config-size"} defaultValue={""} min={"1"} />
              </span>
            </div>
          </div>
          <div className={"noborder"}>
            <div>
              <label>
                <input type={"radio"} id={"config-sameSize-contain"} name={"config-sameSize"} defaultValue={"contain"} defaultChecked />
                {t("Contain")}
              </label>
            </div>
            <div>
            </div>
          </div>
          <div className={"noborder"}>
            <div>
              <label>
                <input type={"radio"} id={"config-sameSize-cover"} name={"config-sameSize"} defaultValue={"cover"} />
                {t("Stretch")}
              </label>
            </div>
            <div>
            </div>
          </div>
          <div className={"noborder nopaddingtop"}>
            <div>
              <label>
                <input type={"radio"} id={"config-sameSize-diff"} name={"config-sameSize"} defaultValue={"diff"} />
                {t("Guide grid")}
              </label>
            </div>
            <div>
              <label>
                <input type={"checkbox"} id={"config-show-guide-grid"} />
                {t("Show")}
              </label>
              {t("🡒")}
              <span className={"config-base-size-dimension"}>
                <input type={"number"} id={"config-baseSize-columns"} name={"config-baseSize"} defaultValue={""} />
              </span>
              <span className={"config-base-size-separator"}>
                {t("×")}
              </span>
              <span className={"config-base-size-dimension"}>
                <input type={"number"} id={"config-baseSize-rows"} name={"config-baseSize"} defaultValue={""} />
              </span>
              <span className={"config-base-size-separator"}>
                {t("×")}
              </span>
              <span className={"config-base-size-dimension"}>
                <input type={"number"} id={"config-baseSize-third"} name={"config-baseSize"} defaultValue={""} />
              </span>
            </div>
          </div>
          <div id={"config-theme-row"}>
            <div>
              {t("Theme")}
            </div>
            <div>
              <select id="config-theme">
                {[...Object.keys(boardThemes), "Custom colors", "Custom textures"].map((theme) => (
                  <option key={theme} value={theme}>{t(theme)}</option>
                ))}
              </select>
            </div>
          </div>
          <div className={"noborder"} id={"config-custom-theme-row"}>
            <div>
              {t("Colors")}
            </div>
            <div>
              <label>
                {t("Light")}
                <input type={"color"} name={"config-custom-theme"} data-theme-key={"light"} />
              </label>
              <br />
              <label>
                {t("Mid")}
                <input type={"color"} name={"config-custom-theme"} data-theme-key={"mid"} />
              </label>
              <br />
              <label>
                {t("Dark")}
                <input type={"color"} name={"config-custom-theme"} data-theme-key={"dark"} />
              </label>
              <br />
            </div>
          </div>
          <div className={"noborder"} id={"config-custom-texture-theme-row"}>
            <div>
              {t("Textures")}
            </div>
            <div>
              <label>
                {t("Light")}
                <input type={"url"} name={"config-custom-texture-theme"} data-theme-key={"light"} placeholder={t.text("Image URL")} />
              </label>
              <br />
              <label>
                {t("Mid")}
                <input type={"url"} name={"config-custom-texture-theme"} data-theme-key={"mid"} placeholder={t.text("Image URL")} />
              </label>
              <br />
              <label>
                {t("Dark")}
                <input type={"url"} name={"config-custom-texture-theme"} data-theme-key={"dark"} placeholder={t.text("Image URL")} />
              </label>
              <br />
            </div>
          </div>
          <div>
            <div>
              {t("Checkered")}
            </div>
            <div>
              <label>
                <input type={"radio"} name={"config-checkered"} defaultValue={""} />
                {t("no")}
              </label>
              <label>
                <input type={"radio"} name={"config-checkered"} defaultValue={"1"} defaultChecked />
                {t("yes")}
              </label>
            </div>
          </div>
          <div>
            <div>
              {t("Inverted")}
            </div>
            <div>
              <label>
                <input type={"radio"} name={"config-inverted"} defaultValue={""} defaultChecked />
                {t("no")}
              </label>
              <label>
                <input type={"radio"} name={"config-inverted"} defaultValue={"1"} />
                {t("yes")}
              </label>
            </div>
          </div>
          <div>
            <div>
              {t("Cells' border")}
            </div>
            <div>
              <label>
                <input type={"radio"} name={"config-grid"} defaultValue={""} defaultChecked />
                {t("no")}
              </label>
              <label>
                <input type={"radio"} name={"config-grid"} defaultValue={"theme"} />
                {t("theme")}
              </label>
              <label>
                <input type={"radio"} name={"config-grid"} defaultValue={"#000000"} data-custom-color-radio="" />
                {t("custom")}
                <input type={"color"} id={"config-grid-custom-color"} defaultValue={"#000000"} aria-label={t.text("Custom cell border color")} />
              </label>
            </div>
          </div>
          <div>
            <div>
              {t("Board's border")}
            </div>
            <div>
              <label>
                <input type={"radio"} name={"config-board-border"} defaultValue={""} />
                {t("no")}
              </label>
              <label>
                <input type={"radio"} name={"config-board-border"} defaultValue={"theme"} defaultChecked />
                {t("theme")}
              </label>
              <label>
                <input type={"radio"} name={"config-board-border"} defaultValue={"#000000"} data-custom-color-radio="" />
                {t("custom")}
                <input type={"color"} id={"config-board-border-custom-color"} defaultValue={"#000000"} aria-label={t.text("Custom board border color")} />
              </label>
            </div>
          </div>
          <h3>
            {t("Sheet")}
          </h3>
          <div>
            <div>
              {t("Format")}
            </div>
            <div>
              <select id={"config-format"} defaultValue="a4">
                <option value={"a0"}>
                  {t("A0")}
                </option>
                <option value={"a1"}>
                  {t("A1")}
                </option>
                <option value={"a2"}>
                  {t("A2")}
                </option>
                <option value={"a3"}>
                  {t("A3")}
                </option>
                <option value={"a4"}>
                  {t("A4")}
                </option>
                <option value={"a5"}>
                  {t("A5")}
                </option>
                <option value={"a6"}>
                  {t("A6")}
                </option>
                <option value={"a7"}>
                  {t("A7")}
                </option>
                <option value={"a8"}>
                  {t("A8")}
                </option>
                <option value={"a9"}>
                  {t("A9")}
                </option>
                <option value={"a10"}>
                  {t("A10")}
                </option>
                <option value={"b0"}>
                  {t("B0")}
                </option>
                <option value={"b1"}>
                  {t("B1")}
                </option>
                <option value={"b2"}>
                  {t("B2")}
                </option>
                <option value={"b3"}>
                  {t("B3")}
                </option>
                <option value={"b4"}>
                  {t("B4")}
                </option>
                <option value={"b5"}>
                  {t("B5")}
                </option>
                <option value={"b6"}>
                  {t("B6")}
                </option>
                <option value={"b7"}>
                  {t("B7")}
                </option>
                <option value={"b8"}>
                  {t("B8")}
                </option>
                <option value={"b9"}>
                  {t("B9")}
                </option>
                <option value={"b10"}>
                  {t("B10")}
                </option>
                <option value={"c0"}>
                  {t("C0")}
                </option>
                <option value={"c1"}>
                  {t("C1")}
                </option>
                <option value={"c2"}>
                  {t("C2")}
                </option>
                <option value={"c3"}>
                  {t("C3")}
                </option>
                <option value={"c4"}>
                  {t("C4")}
                </option>
                <option value={"c5"}>
                  {t("C5")}
                </option>
                <option value={"c6"}>
                  {t("C6")}
                </option>
                <option value={"c7"}>
                  {t("C7")}
                </option>
                <option value={"c8"}>
                  {t("C8")}
                </option>
                <option value={"c9"}>
                  {t("C9")}
                </option>
                <option value={"c10"}>
                  {t("C10")}
                </option>
                <option value={"dl"}>
                  {t("dl")}
                </option>
                <option value={"letter"}>
                  {t("letter")}
                </option>
                <option value={"government-letter"}>
                  {t("government-letter")}
                </option>
                <option value={"legal"}>
                  {t("legal")}
                </option>
                <option value={"junior-legal"}>
                  {t("junior-legal")}
                </option>
                <option value={"ledger"}>
                  {t("ledger")}
                </option>
                <option value={"tabloid"}>
                  {t("tabloid")}
                </option>
                <option value={"credit-card"}>
                  {t("credit-card")}
                </option>
                <option value={"custom"}>
                  {t("Custom size")}
                </option>
              </select>
            </div>
          </div>
          <div className={"noborder"} id={"config-custom-format-row"}>
            <div>
              {t("Size")}
            </div>
            <div>
              {t("Width")}
              <input type={"number"} id={"config-custom-format-width"} min={"1"} step={"0.1"} />
              {t("mm")}
              <br />
              {t("Height")}
              <input type={"number"} id={"config-custom-format-height"} min={"1"} step={"0.1"} />
              {t("mm")}
              <br />
            </div>
          </div>
          <div>
            <div>
              {t("Number of sheets")}
            </div>
            <div>
              <label>
                <input type={"radio"} name={"config-split"} defaultValue={"1"} />
                {t("1")}
              </label>
              <label>
                <input type={"radio"} name={"config-split"} defaultValue={"2"} defaultChecked />
                {t("2")}
              </label>
            </div>
          </div>
          <div className={"noborder"}>
            <div>
              <div className="board-generator-actions">
                <button type="button" id="special-boards-toggle" aria-controls="special-boards-content"
                  aria-expanded={specialBoardsExpanded} onClick={() => setSpecialBoardsExpanded((expanded) => !expanded)}>
                  {t(specialBoardsExpanded ? "Hide special boards" : "Show special boards")}
                </button>
                <button type="button" id="pdf-preview-button" onClick={() => window.dispatchEvent(new Event("pdf-preview-requested"))}>{t("Preview PDF")}</button>
              </div>
            </div>
            <div>
            </div>
          </div>
        </div>
        <section className="special-boards-section">
          <div id="special-boards-content" hidden={!specialBoardsExpanded}>
            <h3>{t("Special boards")}</h3>
            <p>{t("Download printable boards for well-known abstract games.")}</p>
            <p><a href={`${import.meta.env.BASE_URL}board-generator/templates/abstract%20games%20board%20template%20empty.psd`} download>{t("game board template")}</a><span className="board-template-file-type">PSD</span></p>
          <table id="special-boards" className="special-boards">
            <thead>
              <tr>
                <th>{t("Game")}</th>
                <th colSpan={2} className="special-board-column-start">{t("A3")}</th>
                <th colSpan={2} className="special-board-column-start">{t("A4")}</th>
              </tr>
            </thead>
            <tbody>
              {specialBoards.map((board) => (
                <tr key={board.key}>
                  <td>{t(board.name)}</td>
                  {["A3", "A4"].map((format) => (
                    <Fragment key={format}>
                      {(["bw", "color"] as const).map((kind) => {
                        const available = kind === "bw" ? board.bw !== false : board.color === true;
                        return <td key={kind} className={kind === "bw" ? "special-board-column-start" : undefined}>
                          {available
                            ? <a href={`${import.meta.env.BASE_URL}board-generator/boards/${board.key}/${board.key}-${format}-${kind}.pdf`} target="_blank" rel="noreferrer">{t(kind === "bw" ? "Black & White" : "Color")}</a>
                            : <span className="special-board-not-available">{t(kind === "bw" ? "Black & White" : "Color")}</span>}
                        </td>;
                      })}
                    </Fragment>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        </section>
      </div>
      <div className={"bg board-preview"}>
        <canvas id={"preview0"} width={"3508"} height={"3508"}>
        </canvas>
      </div>

    </div>
  );
}
