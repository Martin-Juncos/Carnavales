import { useEffect, useId, useState } from "react";
import { useTema } from "../../../shared/theme/ThemeProvider.jsx";
import {
  normalizarColorHex,
  variablesEstiloComparsa,
} from "../../../shared/theme/paleta-comparsa.js";
import { esLogoDataUrlSeguro } from "../../../shared/utils/logo-comparsa.js";
import styles from "./PasoPadron.module.css";

const COLOR_BASE_SELECTOR = "#e91e63";

export function SelectorColorComparsa({
  nombreComparsa,
  logoDataUrl,
  color,
  onChange,
  disabled = false,
  coloresSugeridos = [],
}) {
  const idTexto = useId();
  const idAyuda = useId();
  const { esOscuro } = useTema();
  const colorNormalizado = normalizarColorHex(color) ?? "";
  const [texto, setTexto] = useState(colorNormalizado);

  useEffect(() => {
    setTexto(colorNormalizado);
  }, [colorNormalizado]);

  const estiloPreview = variablesEstiloComparsa(colorNormalizado, { oscuro: esOscuro });
  const tieneColor = Boolean(colorNormalizado);
  const nombreVisible = nombreComparsa?.trim() || "Nombre de la comparsa";
  const inicial = nombreVisible.charAt(0).toUpperCase();

  function manejarTexto(evento) {
    const valor = evento.target.value;
    setTexto(valor);
    if (valor.trim() === "") {
      onChange("");
      return;
    }
    const validado = normalizarColorHex(valor);
    if (validado) {
      onChange(validado);
    }
  }

  function manejarBlurTexto() {
    if (texto.trim() === "") {
      onChange("");
      setTexto("");
      return;
    }
    const validado = normalizarColorHex(texto);
    if (validado) {
      setTexto(validado);
      onChange(validado);
    } else {
      setTexto(colorNormalizado);
    }
  }

  return (
    <div className={styles.colorBloque}>
      <div className={styles.colorControlesCol}>
        <label htmlFor={idTexto} className={styles.edicionCampo}>
          Color de la comparsa
        </label>
        <div className={styles.colorInputsFila}>
          <input
            type="color"
            name="colorComparsaVisual"
            aria-label="Selector visual de color"
            className={styles.colorPicker}
            value={colorNormalizado || COLOR_BASE_SELECTOR}
            disabled={disabled}
            onChange={(evento) => onChange(evento.target.value.toLowerCase())}
          />
          <input
            id={idTexto}
            type="text"
            className={styles.colorHexInput}
            value={texto}
            placeholder="Predeterminado"
            maxLength={7}
            spellCheck={false}
            autoComplete="off"
            aria-describedby={idAyuda}
            disabled={disabled}
            onChange={manejarTexto}
            onBlur={manejarBlurTexto}
          />
          {tieneColor && (
            <button
              type="button"
              className={styles.colorRestablecerBtn}
              disabled={disabled}
              onClick={() => onChange("")}
            >
              Usar predeterminado
            </button>
          )}
        </div>
        <span id={idAyuda} className={styles.campoAyuda}>
          Color opcional (#RRGGBB) para teñir la cabecera de esta comparsa en la planilla del jurado.
        </span>

        {coloresSugeridos.length > 0 && (
          <div className={styles.colorSugerenciasFila}>
            <span className={styles.colorSugerenciasLabel}>Sugeridos del logo:</span>
            <div className={styles.colorSwatches}>
              {coloresSugeridos.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  className={`${styles.colorSwatch} ${colorNormalizado === hex ? styles.colorSwatchActivo : ""}`}
                  style={{ backgroundColor: hex }}
                  aria-label={`Usar color sugerido del logo ${hex}`}
                  aria-pressed={colorNormalizado === hex}
                  disabled={disabled}
                  onClick={() => onChange(hex)}
                />
              ))}
            </div>
          </div>
        )}
      </div>

      <div className={styles.colorPreviewCol}>
        <span className={styles.colorPreviewEtiqueta}>Vista previa en planilla</span>
        <div
          className={`${styles.colorPreviewCard} ${tieneColor ? styles.colorPreviewCardThemed : ""}`}
          style={estiloPreview}
        >
          <div className={`${styles.colorPreviewHeader} ${tieneColor ? styles.colorPreviewHeaderThemed : ""}`}>
            <div className={styles.colorPreviewComparsaRow}>
              {esLogoDataUrlSeguro(logoDataUrl) ? (
                <img src={logoDataUrl} alt="" className={styles.colorPreviewLogo} />
              ) : (
                <span className={styles.colorPreviewMonograma} aria-hidden="true">{inicial}</span>
              )}
              <span className={styles.colorPreviewNombre}>{nombreVisible}</span>
            </div>
            <p className={styles.colorPreviewRubroLine}>
              <span>Reina de Comparsas</span>
              <span className={styles.colorPreviewSeparador} aria-hidden="true">·</span>
              <span className={styles.colorPreviewParticipante}>Ana Gómez</span>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
