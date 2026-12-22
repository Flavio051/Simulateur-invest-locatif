// Réglages publics de l'import avec l'IA. Tant que supabaseUrl est vide, rien ne change dans le simulateur.
// Ces deux valeurs sont faites pour être visibles dans le navigateur. Aucune clé secrète ici : voir docs/DEPLOIEMENT.md.
window.BILAN_CONFIG = {
  supabaseUrl: "",
  supabaseClePublique: "", // « publishable key » (sb_publishable_…)
  lienActif: false,        // import par lien : true seulement si REGROUPE_IMMO_API_KEY et TESTEURS_CATALOGUE sont posées côté serveur
  catalogueActif: false    // « Trouver un investissement » : mêmes conditions
};
