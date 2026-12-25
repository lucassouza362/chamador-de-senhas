// Abre a tela pedida no endereço. Precisa ser o último arquivo.

/* ---- Rota inicial por hash ---- */
(function(){
  const h = telaDoEndereco();
  if (h === 'atendente' || telas.includes(h)) irPara(h);
})();
if ('speechSynthesis' in window) speechSynthesis.getVoices();
