// Réglages publics du site. Tant que ces deux valeurs sont vides, l'import par IA et le catalogue ne s'affichent pas
// et le simulateur fonctionne comme avant, sans serveur. Mode d'emploi : docs/DEPLOIEMENT.md
//
// N'écris JAMAIS ici une clé secrète (sk-ant-…, sb_secret_…, ri_live_…, service_role) : ce fichier est public.
window.BILAN_CONFIG = {
  supabaseUrl: "",   // https://xxxx.supabase.co
  clePublique: "",   // sb_publishable_… (faite pour être visible)
  catalogue: false   // true seulement quand un fournisseur d'annonces est branché côté serveur
};
