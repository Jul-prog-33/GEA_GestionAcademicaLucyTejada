import { useEffect, useState } from 'react';

export default function ConfiguracionMfa({ uri }) {
  const [result, setResult] = useState({});
  useEffect(() => {
    let active = true;
    import('qrcode').then(module => module.default.toDataURL(uri, { width: 232, margin: 2, errorCorrectionLevel: 'M' }))
      .then(image => { if (active) setResult({ uri, image }); })
      .catch(() => { if (active) setResult({ uri, error: true }); });
    return () => { active = false; };
  }, [uri]);

  const secret = new URL(uri).searchParams.get('secret');
  return <section className="panel">
    <h2>Configura tu autenticador</h2>
    <p>Escanea el QR y escribe el código de seis dígitos que genera tu aplicación.</p>
    {result.uri !== uri ? <p role="status">Generando QR…</p> :
      result.error ? <p role="status">Usa la configuración manual.</p> :
        <img width="232" height="232" src={result.image} alt="Código QR de configuración para la aplicación autenticadora" />}
    <details><summary>Configurar manualmente</summary>
      <p>Agrega una cuenta GEA de tipo TOTP, con seis dígitos y un intervalo de 30 segundos.</p>
      <p>Clave de configuración <code>{secret}</code></p>
      <a className="btn ghost" href={uri}>Abrir en el autenticador</a>
    </details>
  </section>;
}
