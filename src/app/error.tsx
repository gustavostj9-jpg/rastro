'use client';

/** Última rede de proteção. O trajeto já está no aparelho; recarregar retoma a atividade. */
export default function ErrorScreen({ reset }: { error: Error; reset: () => void }) {
  return (
    <main className="page">
      <h1>O app encontrou um erro</h1>
      <p>O trajeto gravado até aqui está salvo no aparelho. Recarregue para continuar.</p>
      <button className="btn big" onClick={() => location.reload()}>Recarregar</button>
      <button className="btn alt" onClick={reset}>Tentar sem recarregar</button>
      <a className="btn big stop" href="tel:112">Emergência: ligar 112</a>
    </main>
  );
}
