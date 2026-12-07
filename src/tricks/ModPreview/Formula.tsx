import { useLocalization } from "../../LocalizationProvider";
import type { ReactNode } from "react";

export type FormulaGrid = { formula: string; values: string };

function formulaCells(line: string) {
  return line.trim().replace(/;$/, "").split(/(\s[=×÷]\s)/).filter(Boolean).map(cell => cell.trim());
}

function formatFormulaGrid(formula: string, values: string) {
  const symbolicCells = formulaCells(formula), valueCells = formulaCells(values);
  return symbolicCells.length === valueCells.length ? { symbolicCells, valueCells } : null;
}

export default function Formula({ formula, grids, children }: { formula: string; grids?: readonly FormulaGrid[]; children?: ReactNode }) {
  const { t } = useLocalization();
  const lines = formula.split(/(?<=;)[ \t]*/);
  return <details className="mp-formula mp-axis-formula">
    <summary className="mp-formula-heading"><strong>{t("mpFormulaLabel")}</strong><span className="mp-formula-chevron" aria-hidden="true" /></summary>
    <div className="mp-formula-content">
    {formula && <code>{lines.map((line, index) => <span key={index}>{line.startsWith("\n") && <br />}{line.trimStart().replace(/:;$/, ":")}{index < lines.length - 1 && <br />}</span>)}</code>}
    {grids?.map(({ formula, values }, gridIndex) => {
      const grid = formatFormulaGrid(formula, values);
      if (!grid) return null;
      return <code className="mp-formula-grid" style={{ gridTemplateColumns: `repeat(${grid.symbolicCells.length}, max-content)` }} key={gridIndex}>
        {grid.symbolicCells.map((cell, index) => <span className="mp-formula-symbol" key={`formula-${index}`}>{cell}</span>)}
        {grid.valueCells.map((cell, index) => <span className="mp-formula-value" key={`value-${index}`}>{cell}</span>)}
      </code>;
    })}
    {children}
    </div>
  </details>;
}
