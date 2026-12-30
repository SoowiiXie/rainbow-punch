// Interpretations are local i18n text, separate from calculation and saved profiles.
var rpAstroText = (() => {
  function aspect(a,b,kind,pair,t) {
    const themes = {Sun:t('synastry.self'),Moon:t('synastry.emotions'),Mercury:t('synastry.communication'),Venus:t('synastry.affection'),Mars:t('synastry.action'),Jupiter:t('synastry.growth'),Saturn:t('synastry.responsibility'),Uranus:t('synastry.freedom'),Neptune:t('synastry.imagination'),Pluto:t('synastry.change'),Ascendant:t('synastry.expression'),Midheaven:t('synastry.ambition')};
    const args = {a:themes[a],b:themes[b]};
    const notes = pair ? {
      0:t('synastry.merge',args),60:t('synastry.opportunity',args),90:t('synastry.friction',args),120:t('synastry.ease',args),180:t('synastry.balance',args)
    } : {
      0:t('synastry.natal_merge',args),60:t('synastry.natal_opportunity',args),90:t('synastry.natal_friction',args),120:t('synastry.natal_ease',args),180:t('synastry.natal_balance',args)
    };
    return {heading:args.a+' × '+args.b,text:notes[kind]};
  }
  return {aspect};
})();
