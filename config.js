// Réglages publics des fonctions reliées au serveur Supabase. Tant que supabaseUrl est vide, rien ne change dans le simulateur.
// Ces deux valeurs sont faites pour être visibles dans le navigateur. Aucune clé secrète ici : voir docs/DEPLOIEMENT.md.
(() => {
  // Phase de test : ouvrir le site une fois avec ?test=1 affiche la recherche sur cet appareil, ?test=0 la masque.
  // Ce n'est qu'un affichage : le serveur refuse tout compte absent de TESTEURS_CATALOGUE.
  const m = location.search.match(/[?&]test=([01])/); let test = m ? m[1] === "1" : false;
  try { if (m) localStorage.setItem("bilan-locatif-test", m[1]); test = localStorage.getItem("bilan-locatif-test") === "1"; } catch (e) {}
  if (/[#&](access_token|error_description)=/.test(location.hash)) test = true; // retour du lien de connexion, parfois dans un autre navigateur
  // Mode démonstration (?demo=1) : tout reste dans ce navigateur, sans compte, avec des données inventées. Voir demo/entree.ts.
  const demo = /[?&]demo=1/.test(location.search);
  window.BILAN_CONFIG = {
    demo,
    supabaseUrl: demo ? "https://demonstration.invalid" : test ? "https://nhwmhharoyzihnyvfngm.supabase.co" : "",
    supabaseClePublique: "sb_publishable_jhj8u3YtU3c_wiLZV0eaUA_3vf_Fb_H",
    fournisseurIA: "Google (Gemini)", // nom affiché aux personnes : à changer en même temps que IA_FOURNISSEUR sur le serveur
    importActif: !demo,   // import avec l'IA : demande la fonction importer-annonce ; sans clé d'IA, un message renvoie au copier-coller classique
    lienActif: false,     // import par lien : demande en plus REGROUPE_IMMO_API_KEY et TESTEURS_CATALOGUE
    catalogueActif: true, // « Trouver un investissement »
    cloudActif: !demo,    // « Sauvegarde en ligne » : demande la table sauvegardes
    compteActif: !demo,   // « Mon compte » : demande la migration des formules
    clePersoActif: !demo, // « Ma propre IA » dans Mon compte (formule Pro) : demande la migration de la clé personnelle et la fonction cle-ia
    alertesActif: false,  // « Alertes nouveaux biens » : ne passer à true qu'une fois la veille allumée sur le serveur
    assistantActif: true, // « Assistant immobilier » : demande les tables et la fonction assistant ; sans clé d'IA, seul le résumé à la main marche
    portefeuilleActif: true, // « Portefeuille » (biens suivis, historique des prix) : demande la migration du portefeuille et la fonction portefeuille
    suiviPrixActif: false // relevé des prix chaque jour : ne passer à true qu'une fois la fonction suivi-prix allumée sur le serveur
  };
  if (demo) document.write('<script src="demo/serveur.js"><\/script>');
})();
