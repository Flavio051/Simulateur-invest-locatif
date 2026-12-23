/* L'espace de travail : barre latérale, discussions, tableau de bord, projets et paramètres.
   Ce fichier affiche et navigue. Les discussions et les biens viennent d'assistant.js, la connexion de connexion.js ; le simulateur garde sa page.
   Aucune recherche d'annonces ne part sans un clic, car elle utilise un quota. */
(function (racine) {
"use strict";
const conf = racine.BILAN_CONFIG || {}, B = racine.BilanLocatif, C = racine.BilanCompte, A = racine.BilanAssistant, X = racine.BilanConnexion, F = racine.BilanPortefeuille; // F : biens suivis, absent si la fonction est éteinte
if (!B || !C || !A || !X) return;
const { esc } = B, PAGE = "bilan-locatif-page", corps = document.body, nf = (v, n) => B.nf(n || 0).format(v), maj = t => t ? t[0].toUpperCase() + t.slice(1) : "";
let route = { page: "simulateur" }, etat = "vide", souci = "", tour = 0, message = "", annonce = ""; // etat : vide, charge, connexion, erreur, pret ; annonce : dernier projet signalé aux alertes
let dossier = null, moi = null, cherche = "", trouvees = null, reprise = false; // dossier : tableau de bord relu à chaque visite ; trouvees : recherche dans les messages ; reprise : une discussion attend à côté du simulateur

/* ---------- Mise en page ---------- */
const style = document.createElement("style");
style.textContent = `
.en-espace{overflow:hidden}
.en-espace .app,.en-espace .theme-toggle{display:none!important}
.es{position:fixed;inset:0;z-index:30;display:grid;grid-template-columns:276px minmax(0,1fr);background:var(--bg);color:var(--ink);padding-top:env(safe-area-inset-top,0px)}
.es button{font:inherit;color:inherit}.es h1,.es h2,.es h3{color:var(--ink)}
.es-cote{display:flex;flex-direction:column;min-height:0;background:var(--surface-2);border-right:1px solid var(--line);padding:12px 10px max(10px,env(safe-area-inset-bottom,0px))}
.es-marque{display:flex;align-items:center;gap:9px;padding:4px 8px 12px;font-family:var(--f-display);font-weight:800;font-size:17px;letter-spacing:-.01em}
.es-marque svg{width:26px;height:26px;color:var(--accent);flex:none}
.es-marque .es-ic{margin-left:auto;display:none}
.es-ic{flex:none;width:36px;height:36px;border-radius:9px;border:0;background:none;display:grid;place-items:center;cursor:pointer;color:var(--muted)!important}
.es-ic:hover{background:var(--surface-3);color:var(--ink)!important}.es-ic svg{width:19px;height:19px}
.es-lien{display:flex;align-items:center;gap:10px;width:100%;min-height:38px;border:0;border-radius:9px;background:none;padding:7px 9px;text-align:left;font-weight:600!important;font-size:14px!important;cursor:pointer}
.es-lien svg{width:18px;height:18px;flex:none;color:var(--muted)}
.es-lien:hover,.es-li:hover{background:var(--surface-3)}
.es-lien[aria-current=page],.es-li[aria-current=true]{background:var(--accent-soft);color:var(--accent-ink)}.es-lien[aria-current=page] svg{color:var(--accent-ink)}
.es-neuve{border:1px solid var(--line-strong);background:var(--surface);margin-bottom:8px;box-shadow:var(--shadow)}
.es-cherche{position:relative;margin:10px 0 4px}.es-cherche svg{position:absolute;left:10px;top:11px;width:16px;height:16px;color:var(--faint)}
.es-cherche input{width:100%;min-height:38px;border:1px solid var(--line);border-radius:9px;background:var(--surface);padding:6px 10px 6px 33px;font-size:14px}
.es-listes{flex:1;min-height:0;overflow:auto;overscroll-behavior:contain;margin:0 -4px;padding:0 4px 10px}
.es-gr{display:flex;align-items:center;justify-content:space-between;margin:14px 0 3px;padding:0 9px;font-size:12px;font-weight:700;color:var(--muted)}.es-gr .es-ic{width:28px;height:28px}.es-gr .es-ic svg{width:16px;height:16px}
.es-listes ul{list-style:none;margin:0;padding:0}
.es-li{display:flex;align-items:center;border-radius:9px;min-width:0}
.es-li>button:first-child{flex:1;min-width:0;border:0;background:none;text-align:left;padding:7px 4px 7px 9px;cursor:pointer;min-height:36px;font-size:14px}
.es-li>button:first-child:last-child{padding-right:9px}
.es-li b{display:block;font-weight:500;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.es-li[aria-current=true] b{font-weight:600}
.es-li small{display:block;color:var(--muted);font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.es-li .es-ic{width:32px;height:32px;opacity:0}.es-li:hover .es-ic,.es-li:focus-within .es-ic,.es-li[aria-current=true] .es-ic{opacity:1}
.es-rien{margin:4px 9px;font-size:13px;color:var(--muted)}
.es-moi{border-top:1px solid var(--line);padding-top:8px}
.es-moi .es-lien small{display:block;font-weight:500;color:var(--muted);font-size:12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.es-moi .es-lien span:nth-child(2){min-width:0;flex:1}
.es-rond{flex:none;width:32px;height:32px;border-radius:50%;background:var(--accent);color:var(--on-accent);display:grid;place-items:center;font-size:13px;font-weight:700}
.es-corps{display:flex;flex-direction:column;min-width:0;min-height:0}
.es-barre,.es-bas,.es-voile{display:none}
.es-page{flex:1;min-height:0;overflow:auto;overscroll-behavior:contain;padding:28px clamp(16px,3.2vw,44px) 40px}
.es-page>*{max-width:1180px;margin-inline:auto}
.es-chat{flex:1;min-height:0;background:var(--surface);padding:16px clamp(14px,2.4vw,30px) max(12px,env(safe-area-inset-bottom,0px))}
.es-demo{flex:none;display:flex;gap:6px 12px;align-items:center;justify-content:center;flex-wrap:wrap;background:var(--warn-soft);color:var(--ink);font-size:13px;padding:7px 14px;text-align:center}

.es-page h1{font-family:var(--f-display);font-size:clamp(24px,2.5vw,31px);letter-spacing:-.018em;line-height:1.15;margin:0;overflow-wrap:anywhere}
.es-page h2{font-family:var(--f-display);font-size:17.5px;margin:0}
.es-tete{display:flex;flex-wrap:wrap;gap:14px 20px;align-items:flex-end;justify-content:space-between;margin-bottom:22px}
.es-tete>div:first-child{min-width:min(100%,280px);flex:1}.es-tete p{margin:6px 0 0;color:var(--muted);max-width:68ch}.es-tete .ctas{margin:0}
.es-puces{display:flex;flex-wrap:wrap;gap:6px 10px;align-items:center;margin-top:9px;color:var(--muted);font-size:13.5px}
.es-st{display:inline-flex;align-items:center;gap:6px;font-size:12.5px;font-weight:700;border-radius:999px;padding:3px 10px;background:var(--pos-soft);color:var(--pos)}
.es-st.pause{background:var(--warn-soft);color:var(--warn)}.es-st.termine{background:var(--surface-3);color:var(--muted)}
.es-grille{display:grid;grid-template-columns:minmax(0,1fr) 350px;gap:18px;align-items:start}.es-grille>*{min-width:0}
.es-col{display:grid;gap:18px;min-width:0}.es-col>*{min-width:0}
.es-page .card{padding:18px}
.es-t{display:flex;flex-wrap:wrap;gap:10px;align-items:center;justify-content:space-between;margin-bottom:12px}.es-t .lnk{flex:none}
.es-chiffres{display:flex;flex-wrap:wrap;gap:6px 34px;margin:0 0 22px;padding:0}.es-chiffres div{display:flex;align-items:baseline;gap:8px}
.es-chiffres dt{order:2;color:var(--muted);font-size:14px}.es-chiffres dd{margin:0;font-family:var(--f-display);font-weight:700;font-size:26px;font-variant-numeric:tabular-nums}
.es-projets{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,270px),1fr));gap:12px}
.es-p{display:flex;flex-direction:column;gap:7px;text-align:left;border:1px solid var(--line);border-radius:14px;background:var(--surface);padding:15px;cursor:pointer;min-width:0;min-height:132px}
.es-p:hover{border-color:var(--accent)}.es-p>span:first-child{display:flex;justify-content:space-between;gap:8px;align-items:flex-start}
.es-p b{font-size:15.5px;overflow-wrap:anywhere;line-height:1.3}.es-p small{color:var(--muted);font-size:13px}.es-p small:last-child{margin-top:auto}
.es-plus{align-items:center;justify-content:center;border-style:dashed;color:var(--accent-ink)!important;font-weight:700!important}.es-plus svg{width:22px;height:22px}
.es-an{list-style:none;margin:0;padding:0}
.es-an li{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:4px 12px;align-items:center;padding:11px 0;border-bottom:1px solid var(--line)}
.es-an li:last-child{border:0;padding-bottom:0}.es-an li:first-child{padding-top:0}
.es-an b{overflow-wrap:anywhere}.es-an small{display:block;color:var(--muted);font-size:13px;overflow-wrap:anywhere}.es-an .ctas{margin:0;flex-wrap:nowrap}
.es-an .plein{border:0;background:none;padding:0;text-align:left;cursor:pointer;min-width:0}.es-an .plein:hover b{color:var(--accent-ink);text-decoration:underline;text-underline-offset:2px}
.es-l{margin:0}.es-l div{padding:8px 0;border-bottom:1px solid var(--line)}
.es-l dt{color:var(--muted);font-size:12.5px}.es-l dd{margin:0;font-weight:600;overflow-wrap:anywhere}
.es-vide{color:var(--muted);margin:0 0 10px;max-width:60ch}.es-vide:last-child{margin:0}
.es-page summary{cursor:pointer;font-weight:600;color:var(--accent-ink)}
.es-dire{display:flex;gap:8px}.es-dire .txt{margin:0;flex:1;min-width:0;min-height:46px;font-size:15.5px}.es-dire .btn{min-height:46px}
.es-g{display:grid;grid-template-columns:repeat(auto-fill,minmax(235px,1fr));gap:14px}
.es-b{border:1px solid var(--line);border-radius:14px;overflow:hidden;display:flex;flex-direction:column;background:var(--surface)}
.es-b .ph{width:100%;aspect-ratio:16/10;object-fit:cover;background:var(--surface-3);display:grid;place-items:center;color:var(--muted);font-size:12.5px}
.es-b .es-c{padding:12px;display:flex;flex-direction:column;gap:6px;flex:1}
.es-b h3{margin:0;font-size:15px;overflow-wrap:anywhere;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden}
.es-b p{margin:0}.es-b .as-bt{align-items:flex-start}.es-b .prix{font-size:17px;font-weight:700;font-variant-numeric:tabular-nums}
.es-b .as-pts{margin:2px 0 4px;font-size:13px}.es-b .ctas{margin-top:auto;padding-top:6px;flex-wrap:nowrap}.es-b [data-es-garder]{flex:none}
[data-espace-alertes]:empty{display:none}
.es-seul{max-width:460px!important;padding:26px!important;margin-top:clamp(10px,7vh,70px)!important}.es-seul h1{font-size:25px;margin-bottom:8px}.es-seul>p{color:var(--muted);margin:0 0 18px}
.es-pas{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,240px),1fr));gap:12px}
.es-pas button{display:grid;gap:5px;text-align:left;border:1px solid var(--line);border-radius:14px;background:var(--surface);padding:18px;cursor:pointer;align-content:start}
.es-pas button:hover{border-color:var(--accent)}.es-pas svg{width:22px;height:22px;color:var(--accent)}.es-pas b{font-size:15.5px}.es-pas span{color:var(--muted);font-size:14px}
.es-reg{display:grid;gap:18px;max-width:720px!important}
.es-f{display:grid;gap:12px}.es-f label{font-weight:600;font-size:13.5px;display:block}.es-f .deux{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,210px),1fr));gap:12px}
.es-f textarea.txt{min-height:74px;resize:vertical}.es-f .txt,.es-f .selbox{min-height:42px}.es-f .msg{margin:0}.es-f .ctas{margin:4px 0 0}

.es-menu{position:fixed;z-index:70;min-width:230px;max-width:min(310px,calc(100vw - 20px));background:var(--surface);border:1px solid var(--line);border-radius:12px;box-shadow:0 14px 44px rgba(8,15,25,.24);padding:5px}
.es-menu button{display:block;width:100%;min-height:40px;border:0;border-radius:8px;background:none;text-align:left;padding:8px 11px;font:inherit;font-size:14px;color:var(--ink);cursor:pointer}
.es-menu button:hover,.es-menu button:focus-visible{background:var(--surface-3)}.es-menu .danger{color:var(--neg)}
.es-choix{display:grid;gap:7px;margin:0 0 12px;max-height:min(46vh,380px);overflow:auto}
.es-choix label{display:flex;gap:10px;align-items:center;border:1px solid var(--line);border-radius:10px;padding:10px 12px;cursor:pointer;min-height:46px}
.es-choix label:has(:checked){border-color:var(--accent);background:var(--accent-soft)}.es-choix small{display:block;color:var(--muted)}.es-choix input{flex:none;width:18px;height:18px;accent-color:var(--accent)}
body.en-espace #tt.m{left:50%!important;right:auto;top:auto!important;bottom:26px;transform:translateX(-50%)}
.es-f .es-coche{display:flex;font-weight:500;gap:10px;align-items:flex-start;font-size:14px;margin:0 0 12px;cursor:pointer}.es-coche input{flex:none;width:18px;height:18px;margin-top:2px;accent-color:var(--accent)}

.es-nav{display:inline-flex;gap:3px;background:var(--surface-3);border-radius:11px;padding:3px}
.es-nav button{border:0;background:none;border-radius:9px;padding:7px 12px;font:inherit;font-size:13.5px;font-weight:700;color:var(--muted);cursor:pointer;white-space:nowrap}
.es-nav [aria-current=page]{background:var(--surface);color:var(--ink);box-shadow:var(--shadow)}
.as-bulle{position:fixed;right:20px;bottom:64px;z-index:40;display:inline-flex;align-items:center;gap:8px;border:0;border-radius:999px;padding:13px 18px;font:inherit;font-weight:700;cursor:pointer;background:var(--accent);color:var(--on-accent);box-shadow:0 8px 26px rgba(8,15,25,.28)}
.as-bulle:hover{filter:brightness(1.08)}.as-bulle svg{width:20px;height:20px}
.en-espace .as-bulle,.volet .as-bulle{display:none}
.es-volet{position:fixed;z-index:50;top:0;right:0;bottom:0;width:min(470px,100vw);display:flex;flex-direction:column;background:var(--surface);border-left:1px solid var(--line);box-shadow:-14px 0 44px rgba(8,15,25,.16);padding:max(10px,env(safe-area-inset-top,0px)) 16px max(12px,env(safe-area-inset-bottom,0px))}
.es-volet-h{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:6px}.es-volet>div:last-child{flex:1;min-height:0}
@media print{.as-bulle,.es,.es-volet,.es-menu{display:none!important}}
@media (max-width:1080px){.es-grille{grid-template-columns:minmax(0,1fr)}}
@media (max-width:860px), (max-height:500px) and (max-width:1000px) and (pointer:coarse){
  .es{grid-template-columns:minmax(0,1fr);height:var(--es-h,100dvh);bottom:auto}
  .es-cote{position:fixed;z-index:3;top:0;bottom:0;left:0;width:min(320px,86vw);padding-top:max(12px,env(safe-area-inset-top,0px));transform:translateX(-102%);transition:transform .22s cubic-bezier(.2,.8,.2,1);visibility:hidden}
  .es-ouvert .es-cote{transform:none;visibility:visible;box-shadow:0 0 60px rgba(8,15,25,.35)}
  .es-ouvert .es-voile{display:block;position:fixed;inset:0;z-index:2;background:rgba(8,15,25,.45)}
  .es-marque .es-ic{display:grid}
  .es-lien,.es-li>button:first-child{min-height:44px}.es-li .es-ic{opacity:1;width:42px;height:42px}
  .es-cherche input{font-size:16px;min-height:44px}.es-cherche svg{top:14px}
  .es-barre{display:flex;align-items:center;gap:4px;flex:none;padding:5px 8px;background:var(--surface);border-bottom:1px solid var(--line)}
  .es-barre .es-ic{width:44px;height:44px}.es-barre b{flex:1;text-align:center;font-family:var(--f-display);font-size:16px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .es-demo{font-size:12px;padding:4px 10px;flex-wrap:nowrap}.es-demo .lnk{flex:none;min-height:32px;font-size:12px}
  body.en-espace #tt.m{left:12px!important;right:12px;top:calc(60px + env(safe-area-inset-top,0px))!important;bottom:auto!important;transform:none}
  .es-page{padding:18px 16px 26px}.es-page .card{padding:15px}
  .es-chat{padding:10px 14px 8px}
  .es-bas{display:grid;grid-auto-flow:column;grid-auto-columns:minmax(0,1fr);flex:none;background:var(--surface);border-top:1px solid var(--line);padding:4px 6px calc(4px + env(safe-area-inset-bottom,0px))}
  .es-bas button{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;min-height:50px;border:0;border-radius:12px;background:none;color:var(--muted);font-size:12px;font-weight:700;cursor:pointer}
  .es-bas svg{width:22px;height:22px}.es-bas [aria-current=page]{color:var(--accent-ink)}
  .es-saisie .es-bas,.es-saisie .es-demo{display:none}
  .es-tete .ctas{width:100%}.es-tete .ctas .btn{flex:1;min-height:44px}
  .es-page .btn.sm{min-height:36px}
  .es-g{display:flex;gap:12px;overflow-x:auto;scroll-snap-type:x mandatory;margin:0 -15px;padding:0 15px 6px;scroll-padding:0 15px}
  .es-b{flex:0 0 min(84%,320px);scroll-snap-align:start}.es-b:only-child{flex-basis:100%}
  .es-dire .txt,.es-f .txt,.es-f .selbox{font-size:16px}
}
@media (max-width:760px), (max-height:500px) and (max-width:1000px) and (pointer:coarse){
  .es-nav{display:none}
  .m-nav.es-4{grid-template-columns:repeat(4,1fr)}.m-nav.es-4 .pi{width:50px}
  .as-bulle{right:max(14px,env(safe-area-inset-right,0px));bottom:calc(var(--nav-h) + env(safe-area-inset-bottom,0px) + 14px);padding:14px}
  .as-bulle span{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
  .es-volet{width:100vw;border:0}
}
@media (prefers-reduced-motion:reduce){.es-cote{transition:none}}`;
document.head.appendChild(style);

const TRACES = {
  menu: "M4 7h16M4 12h16M4 17h16", fermer: "M6 6l12 12M18 6L6 18", plus: "M12 5v14M5 12h14", bulle: "M4 5h16v11H10l-5 4v-4H4z", tableau: "M4 4.5h7v8H4zM13.5 4.5H20v5h-6.5zM13.5 12H20v7.5h-6.5zM4 15h7v4.5H4z", simulateur: "M4 20h16M7 16v-4M12 16V7M17 16v-7",
  lieu: "M12 21s-6.5-5.6-6.5-10.5a6.5 6.5 0 0 1 13 0C18.5 15.4 12 21 12 21zM12 12.8a2.3 2.3 0 1 0 0-4.6 2.3 2.3 0 0 0 0 4.6z", loupe: "M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13zM15.3 15.3 20 20", reglages: "M4 7h9M17 7h3M4 17h3M11 17h9M15 9.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM9 19.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z",
  points: "M5.5 12h.01M12 12h.01M18.5 12h.01", biens: "M3.5 11 12 4l8.5 7M6 9.5V20h12V9.5M8.5 16l2.5-2.5 2 1.5 2.8-3", projet: "M3.5 7.5a2 2 0 0 1 2-2h4l2 2.2h7a2 2 0 0 1 2 2v7.8a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z", eclair: "M13 3 5 14h6l-1 7 8-11h-6z"
};
const ic = k => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${TRACES[k]}" fill="none" stroke="currentColor" stroke-width="${k === "points" ? 3.2 : 1.8}" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const LOGO = document.querySelector(".top .brand svg").outerHTML;
const zone = document.createElement("div"); zone.className = "es"; zone.id = "espace"; zone.hidden = true;
zone.innerHTML = `<aside class="es-cote" id="es-cote" aria-label="Navigation"><div class="es-marque">${LOGO}Bilan Locatif<button type="button" class="es-ic" data-es-tiroir aria-label="Fermer le menu">${ic("fermer")}</button></div>
    <button type="button" class="es-lien es-neuve" data-es-aller="discussion">${ic("plus")}Nouvelle discussion</button>
    <nav aria-label="Pages"><button type="button" class="es-lien" data-es-aller="tableau">${ic("tableau")}Tableau de bord</button>${F ? `<button type="button" class="es-lien" data-es-aller="portefeuille">${ic("biens")}Portefeuille<span class="pf-n" data-pf-n></span></button>` : ""}<button type="button" class="es-lien" data-es-aller="simulateur">${ic("simulateur")}Simulateur</button>${conf.catalogueActif ? `<button type="button" class="es-lien" data-tr-ouvrir>${ic("lieu")}Trouver un bien</button>` : ""}</nav>
    <div class="es-cherche">${ic("loupe")}<input type="search" id="es-cherche" placeholder="Rechercher" aria-label="Rechercher dans vos projets et discussions" autocomplete="off" maxlength="80"></div>
    <div class="es-listes" id="es-listes"></div><div class="es-moi" id="es-moi"></div></aside>
  <div class="es-voile" data-es-tiroir></div>
  <div class="es-corps">${conf.demo ? `<div class="es-demo"><span><b>Démonstration.</b> Données inventées, gardées seulement dans ce navigateur.</span><button type="button" class="lnk" data-es-recommencer>Tout effacer</button></div>` : ""}<header class="es-barre"><button type="button" class="es-ic" data-es-tiroir aria-label="Ouvrir le menu" aria-controls="es-cote">${ic("menu")}</button><b id="es-ou"></b><button type="button" class="es-ic" data-es-aller="discussion" aria-label="Nouvelle discussion">${ic("plus")}</button></header>
    <main class="es-page" id="es-page" tabindex="-1"></main><main class="es-chat" id="es-chat" hidden></main>
    <nav class="es-bas" aria-label="Pages">${[["tableau", "tableau", "Tableau"]].concat(F ? [["portefeuille", "biens", "Portefeuille"]] : [], [["discussion", "bulle", "Discussion"], ["simulateur", "simulateur", "Simulateur"], ["parametres", "reglages", "Paramètres"]]).map(([p, i, t]) => `<button type="button" data-es-aller="${p === "discussion" ? "reprendre" : p}" data-page="${p}">${ic(i)}${t}${p === "portefeuille" ? `<span class="pf-n" data-pf-n></span>` : ""}</button>`).join("")}</nav></div>`;
corps.appendChild(zone);
const page = zone.querySelector("#es-page"), chat = zone.querySelector("#es-chat"), $ = s => zone.querySelector(s);
// Le simulateur garde sa page : une navigation en haut, un bouton en bas sur téléphone, et l'assistant dans un volet
const nav = document.createElement("nav"); nav.className = "es-nav"; nav.setAttribute("aria-label", "Pages");
nav.innerHTML = `<button type="button" data-es-aller="reprendre">Discussion</button><button type="button" data-es-aller="tableau">Tableau de bord</button>${F ? `<button type="button" data-es-aller="portefeuille">Portefeuille</button>` : ""}<button type="button" data-es-aller="simulateur" aria-current="page">Simulateur</button>`;
document.querySelector(".top .brand").after(nav);
const bas = document.querySelector("#m-nav"); bas.classList.add("es-4");
bas.insertAdjacentHTML("afterbegin", `<button type="button" data-es-aller="tableau"><span class="pi">${ic("tableau")}</span><span>Mon espace</span></button>`);
bas.querySelector("button[data-vue=saisie] > span:last-child").textContent = "Le bien"; // « Mon projet » désignerait deux choses
const actions = document.querySelector(".top .actions"), lier = document.createElement("button"); lier.type = "button"; lier.className = "btn"; lier.dataset.esLier = ""; lier.innerHTML = ic("projet") + "Ajouter à un projet"; actions.appendChild(lier);
const lanceur = document.createElement("button"); lanceur.type = "button"; lanceur.className = "as-bulle"; lanceur.dataset.asOuvrir = ""; lanceur.innerHTML = ic("bulle") + "<span>Assistant immobilier</span>"; corps.appendChild(lanceur);
const volet = document.createElement("aside"); volet.className = "es-volet"; volet.hidden = true; volet.setAttribute("aria-label", "Assistant immobilier");
volet.innerHTML = `<div class="es-volet-h"><button type="button" class="btn sm" data-es-agrandir>Ouvrir en grand</button><button type="button" class="es-ic" data-es-fermer-volet aria-label="Fermer l'assistant">${ic("fermer")}</button></div><div></div>`; corps.appendChild(volet);

/* ---------- Navigation ---------- */
const lireRoute = h => { const m = String(h || "").match(/^#?\/(tableau|portefeuille|discussion|projet|parametres|simulateur)(?:\/([\w-]+))?(?:\/([\w-]+))?$/); return m && !(m[1] === "projet" && !m[2]) ? { page: m[1], id: m[2] || "", sous: m[3] || "" } : null; };
const adresse = r => "#/" + [r.page, r.id, r.sous].filter(Boolean).join("/"), ici = () => corps.classList.contains("en-espace");
/* sansAdresse : l'aperçu publié ailleurs que sur le site ne peut pas changer son adresse, seul l'historique avance. */
const noterAdresse = (r, remplace) => { try { history[remplace ? "replaceState" : "pushState"]({ espace: adresse(r) }, "", conf.sansAdresse ? undefined : adresse(r)); } catch (e) {} };
/* L'adresse suit la page : le bouton retour du téléphone fonctionne. La route en mémoire fait foi si le navigateur refuse. */
function aller(r, remplace) {
  if (typeof r === "string") r = lireRoute(r.replace(/^#?\/?/, "#/")) || { page: "tableau", id: "", sous: "" };
  noterAdresse(r, remplace || adresse(r) === adresse(route));
  return montrer(r);
}
function reprendre() { const E = A.etat(); aller(E && E.conversation ? "discussion/" + E.conversation.id : E && !E.projet.libre && !E.conversation && route.page === "projet" ? "discussion/projet/" + E.projet.id : "discussion"); }
async function montrer(r) {
  const avant = route; route = r; message = ""; fermerMenu(); tiroir(false); if (!volet.hidden) fermerVolet();
  const oui = r.page !== "simulateur"; corps.classList.toggle("en-espace", oui); zone.hidden = !oui;
  try { localStorage.setItem(PAGE, adresse(r)); } catch (e) {}
  if (!oui) { reprise = avant.page === "discussion"; const E = A.etat(); lanceur.lastChild.textContent = reprise && E && E.conversation ? "Reprendre la discussion" : "Assistant immobilier"; scrollTo(0, 0); dispatchEvent(new Event("resize")); return; }
  if (avant.page !== r.page || avant.id !== r.id) page.scrollTop = 0;
  await preparer(r);
}
async function preparer(r) {
  const n = ++tour, E = A.etat(); if (!E) etat = "charge"; annonce = ""; dessiner();
  try {
    const s = await C.session(); if (n !== tour) return; if (!s) { etat = "connexion"; return dessiner(); }
    moi = s.user;
    if (r.page === "discussion" && r.id && r.id !== "projet") { if (!(E && E.conversation && E.conversation.id === r.id)) { chat.classList.add("attend"); await A.charger({ conversation: r.id }); } }
    else if (r.page === "projet" || (r.page === "discussion" && r.id === "projet")) { const p = r.page === "projet" ? r.id : r.sous; if (!E || !(E.projet.id === p && !E.conversation)) { if (!E || !A.nouvelle(p)) await A.charger({ projet: p }); } }
    else if (!E) await A.charger({}); else if (r.page === "discussion" && !(E.projet.libre && !E.conversation)) A.nouvelle(null);
    if (n !== tour) return; etat = "pret"; await saluer(); if (n !== tour) return; if (F) { if (r.page === "portefeuille") F.entrer(r.id); else F.compter(); } dessiner(true);
    if (r.page === "tableau" || r.page === "projet") await lireDossier(n);
  } catch (e) {
    if (n !== tour) return; if (e.code === "discussion" || e.code === "projet") { B.toast(e.message); return aller("tableau", true); }
    etat = e.code === "connexion" ? "connexion" : "erreur"; souci = e.dite ? e.message : "Connexion impossible. Vérifiez votre réseau et réessayez."; dessiner();
  }
}
/* Le nom donné à l'inscription, ou celui du compte Google, est repris une fois dans le profil. */
async function saluer() {
  const E = A.etat(), m = moi && moi.user_metadata || {}; if (E.compte && (E.compte.prenom || E.compte.nom)) return;
  const entier = String(m.full_name || m.name || "").trim(), prenom = m.prenom || m.given_name || entier.split(/\s+/)[0] || "", nom = m.nom || m.family_name || entier.split(/\s+/).slice(1).join(" ");
  if (prenom || nom) await A.agir({ action: "compte", prenom, nom }).catch(() => {});
}
async function lireDossier(n) {
  try { const [d] = await Promise.all([A.serveur({ action: "tableau" }), dossier ? A.relire() : null]); dossier = d; } catch (e) { if (!dossier) dossier = { erreur: e.message, analyses: [], favoris: [], recherches: [], simulations: [], opportunites: [] }; }
  if (n === tour) dessiner();
}
const tiroir = oui => { zone.classList.toggle("es-ouvert", oui); if (oui) $("#es-cote .es-ic").focus(); };

/* ---------- Dates et petits textes ---------- */
const jour0 = d => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(), ecart = d => Math.round((jour0(new Date()) - jour0(new Date(d))) / 864e5);
const quand = d => { const n = ecart(d), x = new Date(d); return n <= 0 ? "aujourd'hui à " + x.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }) : n === 1 ? "hier" : n < 7 ? `il y a ${n} jours` : "le " + x.toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: x.getFullYear() === new Date().getFullYear() ? undefined : "numeric" }); };
const GROUPES = [["Aujourd'hui", n => n <= 0], ["Hier", n => n === 1], ["7 derniers jours", n => n > 1 && n <= 7], ["Plus anciennes", n => n > 7]];
const nomProjet = id => { const p = A.etat().projets.find(x => x.id === id); return p ? p.nom : ""; }, type = p => A.etat().parcours[p.parcours] || "Type à préciser", statut = p => `<span class="es-st ${p.statut}">${esc(A.etat().statuts[p.statut])}</span>`;
const lieuDe = p => p.criteres.zones ? String(p.criteres.zones.valeur) : "", budgetDe = p => { const c = p.criteres.budget_max || p.criteres.loyer_max || p.criteres.prix_souhaite; return c ? B.eur(c.valeur) + (p.criteres.budget_max || p.criteres.prix_souhaite ? "" : " par mois") : ""; };
const nu = t => String(t).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

/* ---------- Barre latérale ---------- */
const ligneDisc = (c, extrait) => { const E = A.etat(), p = c.projet_id && nomProjet(c.projet_id); return `<li class="es-li" aria-current="${route.page === "discussion" && !!E.conversation && E.conversation.id === c.id}"><button type="button" data-es-conv="${esc(c.id)}"><b>${esc(c.titre)}</b>${extrait ? `<small>${esc(extrait)}</small>` : p ? `<small>${esc(p)}</small>` : ""}</button><button type="button" class="es-ic" data-es-menu="${esc(c.id)}" aria-label="Actions : ${esc(c.titre)}" aria-haspopup="menu">${ic("points")}</button></li>`; };
const ligneProjet = p => `<li class="es-li" aria-current="${route.page === "projet" && route.id === p.id}"><button type="button" data-es-projet="${esc(p.id)}"><b>${esc(p.nom)}</b></button></li>`;
function dessinerCote() {
  const E = A.etat(), z = $("#es-listes"), haut = z.scrollTop, pret = etat === "pret" && E; let h = "";
  for (const b of zone.querySelectorAll(".es-cote [data-es-aller],.es-bas [data-page]")) { const p = b.dataset.page || b.dataset.esAller; if (!b.classList.contains("es-neuve") && (p === route.page || (p === "tableau" && route.page === "projet"))) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current"); }
  $(".es-cherche").hidden = !pret;
  if (pret) {
    const q = nu(cherche.trim());
    if (q) {
      const P = E.projets.filter(p => nu(p.nom + " " + lieuDe(p)).includes(q)), ids = new Map((trouvees || []).map(x => [x.id, x.extrait])), L = E.conversations.filter(c => ids.has(c.id) || nu(c.titre).includes(q));
      h = (P.length ? `<div class="es-gr">Projets</div><ul>${P.map(ligneProjet).join("")}</ul>` : "") + (L.length ? `<div class="es-gr">Discussions</div><ul>${L.map(c => ligneDisc(c, ids.get(c.id))).join("")}</ul>` : "") || `<p class="es-rien" role="status">${trouvees ? "Aucun résultat." : "Recherche…"}</p>`;
    } else {
      const P = E.projets.filter(p => p.statut !== "termine").slice(0, 7);
      h = `<div class="es-gr">Projets<button type="button" class="es-ic" data-es-nouveau aria-label="Nouveau projet">${ic("plus")}</button></div>${P.length ? `<ul>${P.map(ligneProjet).join("")}</ul>` : `<p class="es-rien">Aucun projet en cours.</p>`}${E.projets.length > P.length ? `<button type="button" class="es-lien" data-es-aller="tableau">Voir les ${E.projets.length} projets</button>` : ""}`
        + (E.conversations.length ? GROUPES.map(([t, f]) => { const L = E.conversations.filter(c => f(ecart(c.modifie_le))); return L.length ? `<div class="es-gr">${t}</div><ul>${L.map(c => ligneDisc(c)).join("")}</ul>` : ""; }).join("") : `<div class="es-gr">Discussions</div><p class="es-rien">Vos discussions se retrouvent ici.</p>`);
    }
  }
  z.innerHTML = h; z.scrollTop = haut;
  const c = E && E.compte || {}, nom = [c.prenom, c.nom].filter(Boolean).join(" "), mail = moi && moi.email || "";
  $("#es-moi").innerHTML = pret ? `<button type="button" class="es-lien" data-es-aller="parametres"${route.page === "parametres" ? ` aria-current="page"` : ""}><span class="es-rond" aria-hidden="true">${esc((nom ? (c.prenom[0] || "") + (c.nom[0] || "") : mail[0] || "?").toUpperCase())}</span><span>${esc(nom || "Mon profil")}<small>${esc(mail)}</small></span>${ic("reglages")}</button>` : "";
}

/* ---------- Pages ---------- */
const TITRES = { tableau: "Tableau de bord", discussion: "Discussion", projet: "Projet", parametres: "Paramètres", portefeuille: "Portefeuille" };
function dessiner(arrivee) {
  if (!ici()) return; const E = A.etat(), pret = etat === "pret" && E, disc = route.page === "discussion" && pret;
  dessinerCote(); chat.hidden = !disc; page.hidden = !!disc; page.toggleAttribute("aria-busy", etat === "charge"); if (A.hote.parentElement !== chat) chat.appendChild(A.hote);
  $("#es-ou").textContent = !pret ? "Bilan Locatif" : disc && !E.projet.libre ? E.projet.nom : route.page === "projet" ? E.projet.nom : route.page === "portefeuille" && F ? F.titre(route) : TITRES[route.page];
  if (disc) { if (arrivee) A.viser(); return; }
  const actif = document.activeElement, garde = page.querySelector("[data-espace-alertes]"), saisi = [...page.querySelectorAll("input[id],textarea[id],select[id]")].filter(x => x.type !== "password").map(x => [x.id, x.value, x.defaultValue]), sel = actif && page.contains(actif) && actif.id ? [actif.id, actif.selectionStart] : null, ouverts = [...page.querySelectorAll("details[open][id]")].map(x => x.id);
  const focus = actif && page.contains(actif) && [...actif.attributes].filter(x => /^data-(es|pf)-/.test(x.name)).map(x => `[${x.name}="${CSS.escape(x.value)}"]`).join("");
  if (etat === "connexion") { if (page.querySelector(".cx")) return; page.innerHTML = `<section class="card es-seul"><h1>Votre espace immobilier</h1><p>Vos projets, vos discussions et vos analyses, retrouvés sur tous vos appareils.</p>${X.bloc("connexion")}<p class="hint" style="margin:18px 0 0">Le simulateur reste ouvert à tous. <button type="button" class="lnk" data-es-aller="simulateur">L'utiliser sans compte</button></p></section>`; return X.animer(page); }
  if (etat === "erreur") { page.innerHTML = `<section class="card es-seul"><h1>Votre espace ne s'ouvre pas</h1><p>${esc(souci)}</p><button type="button" class="btn primary" data-es-relire>Réessayer</button></section>`; return; }
  if (!pret) { page.innerHTML = `<section class="es-seul" role="status"><p>Ouverture de votre espace…</p></section>`; return; }
  page.innerHTML = (message ? `<p class="msg err" role="alert" style="margin-bottom:14px">${esc(message)}</p>` : "") + (route.page === "projet" ? pageProjet(E) : route.page === "parametres" ? pageParametres(E) : route.page === "portefeuille" && F ? F.html(route) : pageTableau(E));
  for (const id of ouverts) { const d = page.querySelector("#" + id); if (d) d.open = true; }
  for (const [id, v, d] of saisi) { const x = page.querySelector("#" + CSS.escape(id)); if (x && !arrivee && v !== d) x.value = v; } // une mise à jour n'efface pas ce qui est en cours de saisie
  if (sel && page.querySelector("#" + CSS.escape(sel[0]))) { const x = page.querySelector("#" + CSS.escape(sel[0])); x.focus({ preventScroll: true }); try { x.setSelectionRange(sel[1], sel[1]); } catch (e) {} }
  else if (focus && page.querySelector(focus)) page.querySelector(focus).focus({ preventScroll: true });
  if (F) F.apres(page); if (route.page !== "projet") return;
  const P = E.projet, z = lieuDe(P), a = page.querySelector("[data-espace-alertes]"); if (garde && a && garde.dataset.projet === P.id) a.replaceWith(garde); // contenu rempli par une autre partie du site
  if (annonce !== P.id + z) { annonce = P.id + z; racine.dispatchEvent(new CustomEvent("bilan-espace", { detail: { projet: P.id, zone: z } })); }
}
const bloc = (titre, dedans, lien, plus) => `<section class="card"${plus || ""}><div class="es-t"><h2>${titre}</h2>${lien || ""}</div>${dedans}</section>`, vide = t => `<p class="es-vide">${t}</p>`, liste = L => `<ul class="es-an">${L.join("")}</ul>`;
const composer = (texte, id) => A.etat().ia ? `<form class="es-dire" data-es-dire="${esc(id || "")}" style="margin-bottom:22px"><input class="txt" id="es-texte" maxlength="2000" autocomplete="off" placeholder="${esc(texte)}" aria-label="Votre message à l'assistant"><button type="submit" class="btn primary">Envoyer</button></form>` : "";

/* Tableau de bord : seulement ce qui est enregistré. Un compteur ou un bloc sans donnée n'est pas rempli à la place de la personne. */
function carteProjet(p) {
  const n = A.etat().conversations.filter(c => c.projet_id === p.id).length, manque = p.bilan.manque.length;
  return `<button type="button" class="es-p" data-es-projet="${esc(p.id)}"><span><b>${esc(p.nom)}</b>${statut(p)}</span><small>${esc([type(p), lieuDe(p), budgetDe(p)].filter(Boolean).join(" · "))}</small><small>${p.bilan.pret ? "L'essentiel est rempli" : manque ? B.plural(manque, "information") + " à compléter" : "À préciser"}${n ? " · " + B.plural(n, "discussion") : ""}</small><small>Modifié ${quand(p.modifie_le)}</small></button>`;
}
const bienNom = (t, ville) => esc(maj(t || "bien") + (ville ? " à " + ville : ""));
function pageTableau(E) {
  const D = dossier, actifs = E.projets.filter(p => p.statut === "actif"), autres = E.projets.filter(p => p.statut !== "actif"), prenom = E.compte.prenom;
  const tete = `<div class="es-tete"><div><h1>${prenom ? `Bonjour ${esc(prenom)}` : "Tableau de bord"}</h1></div><div class="ctas"><button type="button" class="btn" data-es-nouveau>Nouveau projet</button><button type="button" class="btn primary" data-es-aller="discussion">Nouvelle discussion</button></div></div>`;
  if (!E.projets.length && !E.conversations.length) return tete + `<p class="es-vide" style="margin-bottom:16px">Votre espace est vide pour l'instant. Commencez par ce qui vous arrange.</p><div class="es-pas">
    <button type="button" data-es-aller="discussion">${ic("bulle")}<b>Discuter avec l'assistant</b><span>Posez une question ou décrivez votre projet, sans rien préparer.</span></button>
    <button type="button" data-es-nouveau>${ic("projet")}<b>Créer un projet</b><span>Lieu, budget et objectifs, pour chercher et comparer des biens.</span></button>
    <button type="button" data-es-annonce>${ic("eclair")}<b>Analyser une annonce</b><span>Ses chiffres remplissent le simulateur, après votre vérification.</span></button></div>`;
  const n = D && !D.erreur ? [[actifs.length, "projet actif", "projets actifs"], [D.recherches.length, "recherche menée", "recherches menées"], [D.analyses.length, "bien analysé", "biens analysés"], [D.favoris.length, "annonce gardée", "annonces gardées"]].filter(x => x[0]) : [];
  const chiffres = n.length ? `<dl class="es-chiffres">${n.map(([v, un, des]) => `<div><dt>${v > 1 ? des : un}</dt><dd>${nf(v)}</dd></div>`).join("")}</dl>` : "";
  const projets = `<section style="margin-bottom:22px"><div class="es-t"><h2>Projets actifs</h2></div><div class="es-projets">${actifs.map(carteProjet).join("")}<button type="button" class="es-p es-plus" data-es-nouveau>${ic("plus")}Nouveau projet</button></div>${autres.length ? `<details id="es-autres" style="margin-top:14px"><summary>${autres.length > 1 ? autres.length + " projets en pause ou terminés" : "Un projet en pause ou terminé"}</summary><div class="es-projets" style="margin-top:12px">${autres.map(carteProjet).join("")}</div></details>` : ""}</section>`;
  if (!D) return tete + composer("Une question ? Écrivez-la ici") + projets + `<p class="es-vide" role="status">Lecture de vos recherches et de vos analyses…</p>`;
  const derniere = id => D.recherches.find(r => r.projet_id === id), suivies = actifs.filter(p => derniere(p.id) || (p.bilan.pret && !p.bilan.sansAnnonce && conf.catalogueActif));
  const opp = D.opportunites.filter(o => actifs.some(p => p.id === o.projet_id)), opportunites = bloc("Opportunités détectées", opp.length ? `<p class="hint" style="margin:-6px 0 10px">Biens notés ${D.seuil} ou plus sur 100 dans la dernière recherche de chaque projet actif, selon vos critères.</p>` + liste(opp.slice(0, 5).map(o => `<li><div><b>${bienNom(o.type, o.ville)}, ${B.eur(o.prix)}</b><small>${o.note} sur 100 · ${esc(nomProjet(o.projet_id))} · vu ${quand(o.date)}</small></div><div class="ctas"><button type="button" class="btn sm" data-es-voir="${esc(o.ref)}" data-projet="${esc(o.projet_id)}">Voir</button><button type="button" class="btn sm primary" data-es-etudier="${esc(o.ref)}" data-projet="${esc(o.projet_id)}">Analyser</button></div></li>`)) : vide("Les biens les mieux notés de vos recherches apparaîtront ici."));
  const recherches = bloc("Recherches", suivies.length ? liste(suivies.map(p => { const r = derniere(p.id); return `<li><div><b>${esc(p.nom)}</b><small>${r ? `${B.plural(r.resume.retenus, "bien")} ${r.resume.retenus > 1 ? "notés" : "noté"}${r.resume.lieux.length ? ", " + esc(r.resume.lieux.join(", ")) : ""} · ${quand(r.date)}${p.modifie_le > r.date ? " · projet modifié depuis" : ""}` : "Prête à être lancée"}</small></div><button type="button" class="btn sm" data-es-biens="${esc(p.id)}">${r ? "Ouvrir" : "Lancer"}</button></li>`; })) : vide("Une recherche s'ouvre dès qu'un projet contient l'essentiel : type, lieu, budget et type de bien."));
  const analyses = bloc("Dernières analyses", D.analyses.length ? liste(D.analyses.slice(0, 5).map(a => ligneAnalyse(a, true))) : vide("Les biens analysés dans vos projets apparaîtront ici."));
  const favoris = bloc("Annonces sauvegardées", D.favoris.length ? liste(D.favoris.slice(0, 6).map(f => `<li><div><b>${f.apercu.prix ? `${bienNom(f.apercu.type, f.apercu.ville)}, ${B.eur(f.apercu.prix)}` : "Annonce gardée"}</b><small>${esc(nomProjet(f.projet_id))} · gardée ${quand(f.date)}${f.commentaire ? " · " + esc(f.commentaire) : ""}</small></div><button type="button" class="btn sm" data-es-voir="${esc(f.ref)}" data-projet="${esc(f.projet_id)}">Voir</button></li>`)) : vide("Touchez « Garder » sur un bien pour le retrouver ici."));
  const faits = E.conversations.map(c => [c.modifie_le, `Discussion : ${c.titre}`, `data-es-conv="${esc(c.id)}"`]).concat(D.analyses.map(a => [a.date, `Analyse : ${a.type} à ${a.ville}`, `data-es-projet="${esc(a.projet_id)}"`]), D.recherches.map(r => [r.date, `Recherche : ${B.plural(r.resume.retenus, "bien")} pour ${nomProjet(r.projet_id)}`, `data-es-projet="${esc(r.projet_id)}"`]), D.simulations.map(s => [s.date, `Simulation ajoutée : ${s.nom}`, `data-es-projet="${esc(s.projet_id)}"`]), E.projets.map(p => [p.cree_le, `Projet créé : ${p.nom}`, `data-es-projet="${esc(p.id)}"`])).sort((a, b) => a[0] < b[0] ? 1 : -1).slice(0, 8);
  const activite = bloc("Activité récente", liste(faits.map(([d, t, x]) => `<li><button type="button" class="plein" ${x}><b style="font-weight:500">${esc(t)}</b><small>${maj(quand(d))}</small></button></li>`)));
  return tete + composer("Une question ? Écrivez-la ici") + (D.erreur ? `<div class="as-al" style="margin-bottom:16px">${esc(D.erreur)} <button type="button" class="btn sm" data-es-dossier>Réessayer</button></div>` : "") + chiffres + projets + (D.erreur ? "" : `<div class="es-grille"><div class="es-col">${opportunites}${analyses}${favoris}</div><div class="es-col">${recherches}${activite}</div></div>`);
}

/* Page d'un projet */
const LIGNES = 8;
function resume(E) {
  const P = E.projet, L = A.groupes.flatMap(([, x]) => x).filter(k => P.criteres[k] && E.champs[k]), ordre = { indispensable: 0, important: 1, redhibitoire: 1 }, r = k => ordre[P.criteres[k].importance] === undefined ? 2 : ordre[P.criteres[k].importance];
  L.sort((a, b) => r(a) - r(b)); const manque = P.bilan.manque.map(k => A.nom(k).toLowerCase()), plus = L.length - LIGNES;
  return bloc("Résumé du projet", `<dl class="es-l"><div><dt>Type de projet</dt><dd>${esc(type(P))}</dd></div>${L.slice(0, LIGNES).map(k => `<div><dt>${esc(A.nom(k))}${P.criteres[k].origine === "deduit" ? " · à confirmer" : ""}</dt><dd>${esc(A.lisible(k, P.criteres[k].valeur))}</dd></div>`).join("")}</dl>
    ${plus > 0 ? `<p class="hint">Et ${plus > 1 ? plus + " autres informations" : "une autre information"}.</p>` : ""}${P.parcours && manque.length ? `<p class="hint">Il manque encore : ${esc(manque.join(", "))}.</p>` : ""}${P.bilan.alertes.map(t => `<div class="as-al">${esc(t)}</div>`).join("")}
    <details id="es-histo" data-es-histo style="margin-top:12px"><summary>Historique des changements</summary><div>${histo && histo.projet === P.id ? histo.html : ""}</div></details>`, `<button type="button" class="lnk" data-es-modifier="${esc(P.id)}">Modifier</button>`);
}
let histo = null;
async function lireHisto() {
  const E = A.etat(), P = E.projet; let html = "";
  try { const L = (await A.serveur({ action: "historique", projet: P.id })).historique; html = L.length ? liste(L.map(h => `<li><div><b style="font-weight:500">${esc(E.champs[h.champ] ? A.nom(h.champ) : h.champ)} : ${h.critere && E.champs[h.champ] ? esc(A.lisible(h.champ, h.critere.valeur)) : "retiré"}</b><small>${maj(quand(h.date))}</small></div></li>`)) : vide("Aucun changement enregistré."); } catch (e) { html = vide(esc(e.message)); }
  histo = { projet: P.id, html }; const z = page.querySelector("[data-es-histo] div"); if (z && A.etat().projet.id === P.id) z.innerHTML = html;
}
function carte(b) {
  const a = b.avis, s = A.suivi(b.id), garde = !!s && s.statut === "favori", li = (c, x, t) => `<li class="${c}"><span class="s" aria-hidden="true">${x}</span><span>${esc(t)}</span></li>`;
  const de = st => a.criteres.filter(c => c.statut === st).map(c => c.detail), forts = a ? de("ok").concat(a.atouts).slice(0, 2) : [], faibles = a ? de("non").concat(de("presque"), a.attention).slice(0, 2) : [], doute = a && !faibles.length ? de("inconnu").slice(0, 1) : [];
  return `<article class="es-b">${b.photo ? `<img class="ph" data-photo tabindex="0" role="button" src="${esc(b.photo)}" alt="Agrandir la photo" loading="lazy" referrerpolicy="no-referrer">` : `<div class="ph">Sans photo</div>`}<div class="es-c">
    <div class="as-bt"><div><p class="prix">${B.eur(b.prix)}</p><p>${esc([maj(b.type), b.surface ? nf(b.surface, 1) + " m²" : b.terrain ? nf(b.terrain) + " m²" : "", b.ville].filter(Boolean).join(" · "))}</p></div>${a && a.note !== null ? `<div class="as-n ${a.groupe}"><b>${a.note}</b><small>sur 100</small></div>` : ""}</div>
    <h3>${esc(b.titre)}</h3>${b.retire ? `<div class="as-al" style="margin:0">Ce bien n'est plus en vente.</div>` : ""}
    <ul class="as-pts">${forts.map(t => li("plus", "+", t)).join("")}${faibles.map(t => li("moins", "−", t)).join("")}${doute.map(t => li("doute", "?", t)).join("")}</ul>
    <div class="ctas"><button type="button" class="btn sm primary" data-es-etudier="${esc(b.id)}">Analyser</button><button type="button" class="btn sm" data-es-voir="${esc(b.id)}">Voir l'annonce</button><button type="button" class="btn sm" data-es-garder="${esc(b.id)}" aria-pressed="${garde}" aria-label="${garde ? "Retirer des favoris" : "Garder dans mes favoris"}">${garde ? "♥" : "♡"}</button></div></div></article>`;
}
const RANG = { exact: 0, verifier: 1, partiel: 2 }, TROIS = 3;
function recommandes(P) {
  const R = A.resultats(), titre = A.vend() ? "Annonces comparables" : "Biens recommandés", bouton = t => `<button type="button" class="btn primary" data-es-chercher>${t}</button>`, avant = dossier && dossier.recherches.find(r => r.projet_id === P.id);
  if (P.bilan.sansAnnonce) return bloc(titre, vide(esc(P.bilan.sansAnnonce)));
  if (!A.cherchable()) return bloc(titre, vide("La recherche s'ouvrira dès que l'essentiel de votre projet sera connu et confirmé.") + `<button type="button" class="btn" data-es-modifier="${esc(P.id)}">Compléter le projet</button>`);
  if (A.enCours().recherche) return bloc(titre, `<p class="es-vide" role="status">Recherche des biens et calcul des notes…</p>`);
  if (!R) return bloc(titre, vide(avant ? `Dernière recherche ${quand(avant.date)} : ${B.plural(avant.resume.retenus, "bien")} ${avant.resume.retenus > 1 ? "notés" : "noté"}. Relancez-la pour voir les annonces du jour.` : `Votre projet contient l'essentiel. ${A.vend() ? "Regardez à quels prix se proposent les biens proches du vôtre." : "Chaque bien trouvé recevra une note sur 100 selon vos critères."}`) + bouton(avant ? "Relancer la recherche" : A.libelle()));
  if (R.erreur) return bloc(titre, vide(esc(R.erreur)) + bouton("Réessayer"));
  const L = R.biens.filter(b => !(A.suivi(b.id) && A.suivi(b.id).statut === "ecarte")), T = A.trier(L).sort((x, y) => RANG[x.avis.groupe] - RANG[y.avis.groupe]).slice(0, TROIS);
  return bloc(titre, (R.perime ? `<div class="as-al" style="margin-top:0">Votre projet a changé depuis cette recherche. <button type="button" class="btn sm" data-es-chercher>Relancer</button></div>` : "") + (T.length ? `<div class="es-g">${T.map(carte).join("")}</div>` : vide("Aucun bien ne correspond pour l'instant. Ouvrez la recherche pour voir ce que vous pouvez assouplir.")),
    `<button type="button" class="lnk" data-es-montrer="biens" data-sous="resultats">${L.length > TROIS ? `Voir les ${L.length} biens` : "Ouvrir la recherche"}</button>`);
}
function favoris() {
  const F = A.favoris(), L = F ? F.biens.filter(Boolean) : [], tous = `<button type="button" class="lnk" data-es-montrer="biens" data-sous="favoris">${L.length > TROIS ? `Voir les ${L.length} favoris` : "Ouvrir mes favoris"}</button>`;
  if (!F) return bloc("Vos favoris", `<p class="es-vide" role="status">Lecture de vos favoris…</p>`);
  if (F.erreur) return bloc("Vos favoris", vide(esc(F.erreur)) + `<button type="button" class="btn sm" data-es-favoris>Réessayer</button>`);
  if (!L.length && !F.partis.length) return bloc("Vos favoris", vide("Touchez ♡ sur un bien pour le retrouver ici, avec son prix du jour."));
  return bloc("Vos favoris", `<div class="es-g">${L.slice(0, TROIS).map(carte).join("")}</div>${F.partis.length ? `<p class="hint">${F.partis.length > 1 ? F.partis.length + " annonces gardées n'existent" : "Une annonce gardée n'existe"} plus chez le fournisseur.</p>` : ""}`, tous);
}
function resultat(c) {
  if (c.cashflow !== undefined) return c.cashflow >= 0 ? `Il reste ${B.eur(c.cashflow)} par mois` : `À compléter : ${B.eur(-c.cashflow)} par mois`;
  if (c.loyer_equilibre !== undefined) return `Se paie seul à partir de ${B.eur(c.loyer_equilibre)} de loyer`;
  if (c.mensualite !== undefined) return `Mensualité de ${B.eur(c.mensualite)}`;
  return c.prix_m2 !== undefined ? `${nf(c.prix_m2, c.prix_m2 < 100 ? 2 : 0)} € par m²` : "";
}
const ligneAnalyse = (a, projet) => `<li><div><b>${bienNom(a.type, a.ville)}${a.chiffres.prix ? ", " + B.eur(a.chiffres.prix) : ""}</b><small>${esc([resultat(a.chiffres), projet ? nomProjet(a.projet_id) : "", quand(a.date)].filter(Boolean).join(" · "))}</small></div><button type="button" class="btn sm" data-es-etudier="${esc(a.ref)}"${projet ? ` data-projet="${esc(a.projet_id)}"` : ""}>Revoir</button></li>`;
function analyses() {
  const L = A.analyses(); if (!L) return bloc("Analyses", `<p class="es-vide" role="status">Lecture de vos analyses…</p>`);
  if (L.erreur) return bloc("Analyses", vide(esc(L.erreur)) + `<button type="button" class="btn sm" data-es-analyses>Réessayer</button>`);
  return bloc("Analyses", L.liste.length ? liste(L.liste.slice(0, 6).map(a => ligneAnalyse(a))) : vide("Les biens que vous analysez apparaîtront ici."));
}
const ligneSouvenir = s => `<li><div><b style="font-weight:500">${esc(s.texte)}</b><small>${s.origine === "dit" ? "Relevé dans une discussion" : "Écrit par vous"}, ${quand(s.cree_le)}</small></div><div class="ctas">${s.confirme ? `<button type="button" class="btn sm" data-es-souvenir="${s.id}">Modifier</button>` : `<button type="button" class="btn sm primary" data-es-confirmer="${s.id}">Retenir</button>`}<button type="button" class="btn sm danger" data-es-oublier="${s.id}">${s.confirme ? "Oublier" : "Non"}</button></div></li>`;
const ajouterSouvenir = (projet, texte) => `<form class="es-dire" data-es-retenir="${esc(projet)}" style="margin-top:12px"><input class="txt" id="es-retenir" maxlength="300" autocomplete="off" placeholder="${esc(texte)}" aria-label="${esc(texte)}" required><button type="submit" class="btn">Ajouter</button></form>`;
function pageProjet(E) {
  const P = E.projet, disc = E.conversations.filter(c => c.projet_id === P.id), sims = dossier ? dossier.simulations.filter(s => s.projet_id === P.id) : [], memoire = E.souvenirs.filter(s => s.projet_id === P.id), rech = dossier ? dossier.recherches.filter(r => r.projet_id === P.id) : [];
  return `<div class="es-tete"><div><h1>${esc(P.nom)}</h1>${P.description ? `<p>${esc(P.description)}</p>` : ""}<div class="es-puces">${statut(P)}<span>${esc([type(P), lieuDe(P), budgetDe(P)].filter(Boolean).join(" · "))}</span><span>Créé ${quand(P.cree_le)}, modifié ${quand(P.modifie_le)}</span></div></div>
      <div class="ctas"><button type="button" class="btn" data-es-modifier="${esc(P.id)}">Modifier</button><button type="button" class="btn primary" data-es-disc-projet="${esc(P.id)}">Nouvelle discussion</button></div></div>
    ${composer("Une question sur ce projet ?", P.id)}
    <div class="es-grille"><div class="es-col">
      ${bloc("Discussions", disc.length ? liste(disc.map(c => `<li><button type="button" class="plein" data-es-conv="${esc(c.id)}"><b>${esc(c.titre)}</b><small>${maj(quand(c.modifie_le))}</small></button><button type="button" class="es-ic" data-es-menu="${esc(c.id)}" aria-label="Actions : ${esc(c.titre)}" aria-haspopup="menu">${ic("points")}</button></li>`)) : vide("Aucune discussion dans ce projet."), E.conversations.some(c => c.projet_id !== P.id) ? `<button type="button" class="lnk" data-es-rattacher="${esc(P.id)}">Rattacher une discussion</button>` : "")}
      ${F ? F.duProjet(P.id) : ""}<section class="card" data-espace-alertes data-projet="${esc(P.id)}"></section>${P.parcours ? recommandes(P) + favoris() + analyses() : ""}
      ${bloc("Simulations", sims.length ? liste(sims.map(s => `<li><div><b>${esc(s.nom)}</b><small>${esc([resultat(s.chiffres), "ajoutée " + quand(s.date)].filter(Boolean).join(" · "))}</small></div><div class="ctas"><button type="button" class="btn sm" data-es-sim="${esc(s.simulation)}">Ouvrir</button><button type="button" class="btn sm" data-es-delier="${esc(s.simulation)}">Retirer</button></div></li>`)) : vide("Ajoutez ici les simulations faites pour ce projet : l'assistant connaîtra leurs résultats."), `<button type="button" class="lnk" data-es-lier-ici="${esc(P.id)}">Ajouter une simulation</button>`)}
    </div><aside class="es-col">${resume(E)}
      ${bloc("Mémoire du projet", (memoire.length ? liste(memoire.map(ligneSouvenir)) : vide("Vos décisions et vos contraintes, utilisées seulement dans ce projet.")) + ajouterSouvenir(P.id, "Une décision à retenir"))}
      ${rech.length ? bloc("Recherches passées", liste(rech.slice(0, 5).map(r => `<li><div><b style="font-weight:500">${B.plural(r.resume.retenus, "bien")} ${r.resume.retenus > 1 ? "notés" : "noté"}${r.resume.lieux.length ? ", " + esc(r.resume.lieux.join(", ")) : ""}</b><small>${maj(quand(r.date))}</small></div></li>`))) : ""}
      <div><button type="button" class="btn sm danger" data-es-supprimer="${esc(P.id)}">Supprimer ce projet</button></div></aside></div>`;
}
function pageParametres(E) {
  const c = E.compte, L = E.souvenirs.filter(s => !s.projet_id), attente = L.filter(s => !s.confirme), gardes = L.filter(s => s.confirme), parProjet = E.projets.map(p => [p, E.souvenirs.filter(s => s.projet_id === p.id).length]).filter(x => x[1]);
  return `<div class="es-tete es-reg"><div><h1>Paramètres</h1></div></div><div class="es-reg">
    ${bloc("Profil", `<form class="es-f" data-es-profil><div class="deux"><div><label for="es-prenom">Prénom</label><input class="txt" id="es-prenom" autocomplete="given-name" maxlength="60" value="${esc(c.prenom)}"></div><div><label for="es-nom">Nom</label><input class="txt" id="es-nom" autocomplete="family-name" maxlength="60" value="${esc(c.nom)}"></div></div><p class="hint" style="margin:0">Adresse du compte : ${esc(moi && moi.email || "")}</p><p class="msg" role="status"></p><div class="ctas"><button type="submit" class="btn primary">Enregistrer</button></div></form>`)}
    ${bloc("Ce que l'assistant retient de vous", vide("Vos préférences générales, utilisées dans toutes vos discussions. Vous pouvez les corriger ou les effacer à tout moment.")
      + (attente.length ? `<h3 style="font-size:14px;margin:14px 0 8px">À confirmer, pas encore utilisé</h3>` + liste(attente.map(ligneSouvenir)) : "") + (gardes.length ? (attente.length ? `<h3 style="font-size:14px;margin:16px 0 8px">Retenu</h3>` : "") + liste(gardes.map(ligneSouvenir)) : "") + ajouterSouvenir("", "Une préférence à retenir")
      + (parProjet.length ? `<p class="hint" style="margin-top:14px">Chaque projet a aussi sa propre mémoire : ${parProjet.map(([p, n]) => `<button type="button" class="lnk" data-es-projet="${esc(p.id)}">${esc(p.nom)} (${n})</button>`).join(", ")}.</p>` : ""))}
    ${bloc("Compte", `<div class="ctas" style="margin:0">${conf.demo ? "" : `<button type="button" class="btn" data-es-mdp>Choisir un nouveau mot de passe</button>`}${C.ecrans.compte ? `<button type="button" class="btn" data-cp-ouvrir>Ma formule et mes données</button>` : ""}${C.ecrans.cloud ? `<button type="button" class="btn" data-cl-ouvrir>Simulations en ligne et suppression du compte</button>` : ""}<button type="button" class="btn" data-es-theme>${B.estSombre() ? "Passer au thème clair" : "Passer au thème sombre"}</button><button type="button" class="btn" data-es-sortir>${conf.demo ? "Quitter la démonstration" : "Se déconnecter"}</button></div>`)}</div>`;
}

/* ---------- Menus et fenêtres ---------- */
let menu = null;
const fermerMenu = () => { if (!menu) return; const b = menu.bouton; menu.remove(); menu = null; if (b.isConnected) { b.setAttribute("aria-expanded", "false"); b.focus({ preventScroll: true }); } };
function ouvrirMenu(b, L) {
  const encore = menu && menu.bouton === b; fermerMenu(); if (encore) return;
  menu = document.createElement("div"); menu.className = "es-menu"; menu.setAttribute("role", "menu"); menu.bouton = b; b.setAttribute("aria-expanded", "true");
  for (const [t, f, danger] of L) { const x = document.createElement("button"); x.type = "button"; x.setAttribute("role", "menuitem"); x.textContent = t; if (danger) x.className = "danger"; x.onclick = () => { fermerMenu(); f(); }; menu.appendChild(x); }
  corps.appendChild(menu); const r = b.getBoundingClientRect(), m = menu.getBoundingClientRect();
  menu.style.left = Math.max(10, Math.min(r.left, innerWidth - m.width - 10)) + "px"; menu.style.top = (r.bottom + m.height + 8 < innerHeight ? r.bottom + 4 : Math.max(10, r.top - m.height - 4)) + "px"; menu.firstChild.focus({ preventScroll: true });
}
/* Une fenêtre avec un formulaire : f reçoit les valeurs, un refus du serveur s'affiche sans rien perdre de la saisie. */
function demander(titre, dedans, bouton, f, danger) {
  B.openModal(B.mHead(titre) + `<form class="es-f" data-es-fen>${dedans}<p class="msg err" role="alert"></p><div class="ctas"><button type="submit" class="btn ${danger ? "danger" : "primary"}">${bouton}</button><button type="button" class="btn" data-es-annuler>Annuler</button></div></form>`);
  const x = document.querySelector("#dialog [data-es-fen]"); x.onsubmit = async ev => { ev.preventDefault(); const b = x.querySelector("[type=submit]"); if (b.disabled) return; b.disabled = true; x.querySelector(".msg.err").textContent = ""; try { await f(x); if (x.isConnected) B.fermer(); } catch (e) { x.querySelector(".msg.err").textContent = e.dite ? e.message : "Cela n'a pas marché. Réessayez."; b.disabled = false; } };
  return x;
}
const conv = id => A.etat().conversations.find(c => c.id === id);
function menuDiscussion(b) {
  const c = conv(b.dataset.esMenu); if (!c) return;
  ouvrirMenu(b, [["Renommer", () => renommer(c)], [c.projet_id ? "Déplacer vers un autre projet" : "Rattacher à un projet", () => ranger(c)]].concat(c.projet_id ? [["Détacher du projet", () => action(() => A.agir({ action: "ranger", conversation: c.id, projet: null }), "Discussion détachée du projet.")]] : [], c.projet_id && !(route.page === "projet" && route.id === c.projet_id) ? [["Ouvrir le projet", () => aller("projet/" + c.projet_id)]] : [], [["Supprimer", () => supprimerDiscussion(c), true]]));
}
async function action(f, fait) { try { await f(); if (fait) B.toast(fait); dessiner(); } catch (e) { B.toast(e.dite ? e.message : "Cela n'a pas marché. Réessayez."); } }
const renommer = c => demander("Renommer la discussion", `<div><label for="es-titre">Titre</label><input class="txt" id="es-titre" maxlength="80" required value="${esc(c.titre)}"></div>`, "Renommer", x => A.agir({ action: "renommer", conversation: c.id, titre: x.querySelector("#es-titre").value })).querySelector("#es-titre").select();
const supprimerDiscussion = c => demander("Supprimer cette discussion ?", `<p style="margin:0">« ${esc(c.titre)} » et tous ses messages seront effacés. C'est définitif.${c.projet_id ? " Le projet n'est pas touché." : ""}</p>`, "Supprimer", async () => { const la = route.page === "discussion" && A.etat().conversation && A.etat().conversation.id === c.id; await A.serveur({ action: "supprimer_discussion", conversation: c.id }); await A.relire(); if (la) aller("discussion", true); }, true);
const choixProjets = (coche, sans) => `<div class="es-choix">${sans ? `<label><input type="radio" name="es-pr" value=""${coche ? "" : " checked"}><span>Sans projet</span></label>` : ""}${A.etat().projets.map(p => `<label><input type="radio" name="es-pr" value="${esc(p.id)}"${p.id === coche ? " checked" : ""} required><span>${esc(p.nom)}<small>${esc([type(p), lieuDe(p)].filter(Boolean).join(" · "))}</small></span></label>`).join("")}</div>`;
const choisi = x => { const r = x.querySelector("[name=es-pr]:checked"); return r ? r.value : ""; };
function ranger(c) {
  if (!A.etat().projets.length) return formProjet(null, c.id);
  demander(c.projet_id ? "Déplacer la discussion" : "Rattacher à un projet", choixProjets(c.projet_id || "", true) + (c.projet_id ? "" : `<label class="es-coche"><input type="checkbox" id="es-reprendre" checked><span>Ajouter aussi au projet ce qui a été noté dans cette discussion. Ce que le projet contient déjà ne change pas.</span></label>`) + `<button type="button" class="lnk" style="justify-self:start" data-es-projet-depuis="${esc(c.id)}">Créer un nouveau projet</button>`, "Enregistrer", async x => {
    const p = choisi(x), r = x.querySelector("#es-reprendre"); if (p === (c.projet_id || "")) return; await A.agir({ action: "ranger", conversation: c.id, projet: p || null, reprendre: !!p && !!r && r.checked }); B.toast(p ? `Discussion rangée dans « ${nomProjet(p)} ».` : "Discussion détachée du projet.");
  });
}
/* Nouvelle discussion pas encore écrite : on choisit seulement où elle sera rangée */
function choisirLieu() { const E = A.etat(); if (!E.projets.length) return formProjet(null, ""); demander("Où ranger cette discussion ?", choixProjets(E.projet.libre ? "" : E.projet.id, true), "Choisir", async x => { const p = choisi(x); await aller(p ? "discussion/projet/" + p : "discussion", true); }); }
function rattacherIci(id) {
  const L = A.etat().conversations.filter(c => c.projet_id !== id);
  demander("Rattacher une discussion", `<div class="es-choix">${L.map(c => `<label><input type="radio" name="es-pr" value="${esc(c.id)}" required><span>${esc(c.titre)}<small>${esc([c.projet_id ? "Actuellement dans " + nomProjet(c.projet_id) : "Sans projet", quand(c.modifie_le)].join(" · "))}</small></span></label>`).join("")}</div><label class="es-coche"><input type="checkbox" id="es-reprendre" checked><span>Ajouter aussi au projet ce qui a été noté dans une discussion sans projet. Ce que le projet contient déjà ne change pas.</span></label>`, "Rattacher", async x => { await A.agir({ action: "ranger", conversation: choisi(x), projet: id, reprendre: x.querySelector("#es-reprendre").checked }); });
}
const PRINCIPAUX = ["zones", "type_bien", "operation", "projet_terrain", "budget_max", "loyer_max", "prix_souhaite", "apport", "financement", "surface_bien", "objectif"];
/* Le même formulaire crée et modifie. Les champs suivent le type de projet ; seuls ceux qui changent sont envoyés. */
function formProjet(p, conversation) {
  const E = A.etat(), depuis = conversation !== undefined && E.projet.libre && (E.conversation ? E.conversation.id : "") === conversation ? E.projet : null, C0 = p ? p.criteres : depuis ? depuis.criteres : {}, V = {};
  const texte = k => C0[k] === undefined ? "" : E.champs[k].genre === "nombre" ? String(C0[k].valeur).replace(".", ",") : String(C0[k].valeur);
  const champ = (k, par) => { const c = E.champs[k], v = V[k] !== undefined ? V[k] : texte(k), id = "es-c-" + k; return `<div><label for="${id}">${esc(c.noms && c.noms[par] || c.nom)}${c.unite ? ` (${esc(c.unite)})` : ""}</label>${c.genre === "choix" ? `<select class="selbox" id="${id}" data-champ="${k}"><option value="">Non précisé</option>${Object.entries(c.choix).map(([a, t]) => `<option value="${a}"${a === v ? " selected" : ""}>${esc(t)}</option>`).join("")}</select>` : `<input class="txt" id="${id}" data-champ="${k}" maxlength="300"${c.genre === "nombre" ? ` inputmode="${c.min < 0 ? "text" : "decimal"}"` : ""} value="${esc(v)}">`}</div>`; };
  const champs = (par, ouvert) => { const u = k => { const c = E.champs[k]; return !!c && (c.pour ? c.pour.includes(par) : !(c.sauf || []).includes(par)); }, base = PRINCIPAUX.filter(u); return `<div class="deux">${base.map(k => champ(k, par)).join("")}</div>${par ? `<details${ouvert ? " open" : ""}><summary class="lnk">Tous les critères</summary>${A.groupes.map(([t, L]) => [t, L.filter(k => u(k) && !base.includes(k))]).filter(x => x[1].length).map(([t, L]) => `<h3 style="font-size:14px;margin:16px 0 8px">${t}</h3><div class="deux">${L.map(k => champ(k, par)).join("")}</div>`).join("")}</details>` : `<p class="hint" style="margin:0">Les autres critères dépendent du type de projet.</p>`}`; };
  const par0 = p ? p.parcours : depuis ? depuis.parcours : null;
  const x = demander(p ? "Modifier le projet" : "Nouveau projet", `<div><label for="es-pn">Nom du projet</label><input class="txt" id="es-pn" maxlength="80" required placeholder="Studio à Reims" value="${esc(p ? p.nom : "")}"></div>
    <div class="deux"><div><label for="es-pt">Type de projet</label><select class="selbox" id="es-pt"><option value=""${par0 ? "" : " selected"}${p && p.parcours ? " disabled" : ""}>À préciser</option>${Object.entries(E.parcours).map(([k, t]) => `<option value="${k}"${k === par0 ? " selected" : ""}>${esc(t)}</option>`).join("")}</select></div>
    ${p ? `<div><label for="es-ps">Statut</label><select class="selbox" id="es-ps">${Object.entries(E.statuts).map(([k, t]) => `<option value="${k}"${k === p.statut ? " selected" : ""}>${esc(t)}</option>`).join("")}</select></div>` : ""}</div>
    <div><label for="es-pd">Description</label><textarea class="txt" id="es-pd" maxlength="1000" placeholder="Facultatif">${esc(p ? p.description : "")}</textarea></div><div id="es-pc" class="es-f">${champs(par0)}</div>`, p ? "Enregistrer" : "Créer le projet", async x => {
    retenir(); const criteres = {}; for (const c of x.querySelectorAll("[data-champ]")) if (c.value.trim() !== texte(c.dataset.champ) || (depuis && conversation === "" && c.value.trim())) criteres[c.dataset.champ] = c.value.trim();
    const base = { nom: x.querySelector("#es-pn").value, parcours: x.querySelector("#es-pt").value || undefined, description: x.querySelector("#es-pd").value, criteres };
    if (p) { await A.agir(Object.assign({ action: "decrire", projet: p.id, statut: x.querySelector("#es-ps").value }, base)); histo = null; B.toast("Projet enregistré."); return; }
    const r = await A.agir(Object.assign({ action: "creer", conversation: conversation || undefined }, base)); B.toast(`Projet « ${r.projet.nom} » créé.`); if (!conversation) await aller(route.page === "discussion" && conversation === "" ? "discussion/projet/" + r.projet.id : "projet/" + r.projet.id);
  });
  const retenir = () => { for (const c of x.querySelectorAll("[data-champ]")) V[c.dataset.champ] = c.value; };
  x.querySelector("#es-pt").onchange = ev => { retenir(); const d = x.querySelector("#es-pc details"); x.querySelector("#es-pc").innerHTML = champs(ev.target.value || null, d && d.open); };
}
function supprimerProjet(p) {
  const n = A.etat().conversations.filter(c => c.projet_id === p.id).length;
  demander("Supprimer ce projet ?", `<p style="margin:0">« ${esc(p.nom)} », ses favoris, ses analyses, ses recherches et sa mémoire seront effacés. C'est définitif. Vos simulations restent dans le simulateur.</p>${n ? `<label class="es-coche"><input type="checkbox" id="es-avec"><span>Supprimer aussi ${n > 1 ? `ses ${n} discussions` : "sa discussion"}. Sinon, ${n > 1 ? "elles restent" : "elle reste"} dans votre historique, sans projet.</span></label>` : ""}`, "Supprimer le projet", async x => { const c = x.querySelector("#es-avec"); await A.serveur({ action: "supprimer", projet: p.id, discussions: !!c && c.checked }); await A.relire(); dossier = null; await aller("tableau", true); }, true);
}
const chiffresDe = s => { try { return racine.BilanAnalyse.simulation(B.moteur, s).chiffres; } catch (e) { return {}; } };
async function lierSimulation(projet, s) { await A.serveur({ action: "lier_simulation", projet, simulation: s.id, nom: s.nom, chiffres: chiffresDe(s.s) }); dossier = await A.serveur({ action: "tableau" }); B.toast(`Simulation ajoutée à « ${nomProjet(projet)} ».`); }
function lierIci(id) {
  const deja = dossier ? dossier.simulations.filter(s => s.projet_id === id).map(s => s.simulation) : [], L = B.simulations().filter(s => !deja.includes(s.id));
  if (!L.length) return demander("Ajouter une simulation", `<p style="margin:0">Aucune simulation à ajouter sur cet appareil. Ouvrez le simulateur pour en créer une.</p>`, "Ouvrir le simulateur", () => aller("simulateur"));
  demander("Ajouter une simulation", `<div class="es-choix">${L.map(s => `<label><input type="radio" name="es-pr" value="${esc(s.id)}" required><span>${esc(s.nom)}</span></label>`).join("")}</div>`, "Ajouter", async x => { await lierSimulation(id, L.find(s => s.id === choisi(x))); dessiner(); });
}
async function lierDepuisSimulateur() {
  const s = B.simulations().find(x => x.affichee); if (!s) return B.toast("Donne d'abord un nom à cette simulation.");
  if (!A.etat()) { if (!await C.session()) return C.avecCompte("espace"); await A.charger({}); etat = "pret"; }
  if (!A.etat().projets.length) return formProjet(null); demander("Ajouter à un projet", choixProjets("", false), "Ajouter", x => lierSimulation(choisi(x), s));
}

/* ---------- Volet à côté du simulateur ---------- */
async function ouvrirVolet() {
  let s = null; try { s = await C.session(); } catch (e) { return B.toast("Connexion impossible. Vérifie ton réseau."); } if (!s) return C.avecCompte("assistant"); moi = s.user;
  volet.lastElementChild.appendChild(A.hote); volet.hidden = false; corps.classList.add("volet");
  try { if (!A.etat()) { await A.charger({}); etat = "pret"; } if (reprise) A.parlerSimulation(); A.viser(); } catch (e) { fermerVolet(); B.toast(e.message); }
}
function fermerVolet() { volet.hidden = true; corps.classList.remove("volet"); chat.appendChild(A.hote); }

/* ---------- Actions ---------- */
/* Un bien vu depuis le tableau de bord s'ouvre dans son projet : ses critères et sa mémoire, jamais ceux d'un autre. */
const contexte = async id => { const E = A.etat(); if (id && !(E.projet.id === id && !E.conversation) && !A.nouvelle(id)) await A.charger({ projet: id }); };
const versBiens = () => aller("discussion/projet/" + A.etat().projet.id);
document.addEventListener("click", async ev => {
  const c = s => ev.target.closest && ev.target.closest(s); let b;
  if (menu && !c(".es-menu") && !c("[aria-haspopup=menu]")) fermerMenu();
  if (c("[data-as-ouvrir]")) { if (c("#dialog")) B.fermer(); return ouvrirVolet(); }
  if (b = c("[data-es-aller]")) { if (c("#dialog")) B.fermer(); return b.dataset.esAller === "reprendre" ? reprendre() : aller(b.dataset.esAller); }
  if (c("[data-es-agrandir]")) return reprendre();
  if (c("[data-es-fermer-volet]")) return fermerVolet();
  if (c("[data-es-annuler]")) return B.fermer();
  if (c("[data-es-tiroir]")) return tiroir(!zone.classList.contains("es-ouvert"));
  if (c("[data-es-recommencer]")) return void demander("Effacer la démonstration ?", `<p style="margin:0">Les projets et les discussions de la démonstration seront effacés de ce navigateur. Vos simulations restent.</p>`, "Tout effacer", () => racine.BilanDemo.recommencer(), true);
  if (c("[data-es-lier]")) return lierDepuisSimulateur().catch(e => B.toast(e.message));
  if (c("[data-es-connexion]")) return C.avecCompte("assistant");
  if (b = c("[data-es-conv]")) return aller("discussion/" + b.dataset.esConv);
  if (b = c("[data-es-projet]")) return aller("projet/" + b.dataset.esProjet);
  if (b = c("[data-es-menu]")) return menuDiscussion(b);
  if (b = c("[data-es-ranger]")) { const x = conv(b.dataset.esRanger); return x && ranger(x); }
  if (c("[data-es-choisir]")) return choisirLieu();
  if (b = c("[data-es-projet-depuis]")) return formProjet(null, b.dataset.esProjetDepuis);
  if (c("[data-es-nouveau]")) return formProjet(null);
  if (c("[data-es-annonce]")) return conf.importActif === false ? B.ouvrirImport() : C.avecCompte("import");
  if (b = c("[data-es-plus]")) return ouvrirMenu(b, [["Analyser une annonce", () => conf.importActif === false ? B.ouvrirImport() : C.avecCompte("import")]].concat(B.simulations().some(s => s.affichee) ? [["Parler de ma simulation", () => { if (!A.parlerSimulation()) B.toast("Cette simulation n'est pas encore complète."); A.viser(); }]] : [], F ? [["Suivre le prix d'un bien", () => F.ajouter()]] : [], conf.catalogueActif ? [["Trouver un bien", () => C.avecCompte("recherche")]] : []));
  if (!c("#es-page")) return;
  message = "";
  if (c("[data-es-relire]")) { etat = "vide"; return preparer(route); }
  if (c("[data-es-dossier]")) { dossier = null; dessiner(); return lireDossier(tour); }
  if (b = c("[data-es-modifier]")) return formProjet(A.etat().projets.find(p => p.id === b.dataset.esModifier));
  if (b = c("[data-es-supprimer]")) return supprimerProjet(A.etat().projets.find(p => p.id === b.dataset.esSupprimer));
  if (b = c("[data-es-disc-projet]")) return aller("discussion/projet/" + b.dataset.esDiscProjet);
  if (b = c("[data-es-rattacher]")) return rattacherIci(b.dataset.esRattacher);
  if (b = c("[data-es-lier-ici]")) return lierIci(b.dataset.esLierIci);
  if (b = c("[data-es-sim]")) { if (!B.ouvrirSimulation(b.dataset.esSim)) B.toast("Cette simulation n'est pas sur cet appareil. La sauvegarde en ligne permet de la retrouver."); return; }
  if (b = c("[data-es-delier]")) return action(async () => { await A.serveur({ action: "delier_simulation", projet: route.id, simulation: b.dataset.esDelier }); dossier = await A.serveur({ action: "tableau" }); }, "Simulation retirée du projet. Elle reste dans le simulateur.");
  if (b = c("[data-es-confirmer]")) return action(() => A.agir({ action: "souvenir", id: +b.dataset.esConfirmer }));
  if (b = c("[data-es-oublier]")) return action(() => A.agir({ action: "oublier_souvenir", id: +b.dataset.esOublier }), "Information oubliée.");
  if (b = c("[data-es-souvenir]")) { const s = A.etat().souvenirs.find(x => x.id === +b.dataset.esSouvenir); return void demander("Modifier", `<div><label for="es-sv">À retenir</label><textarea class="txt" id="es-sv" maxlength="300" required>${esc(s.texte)}</textarea></div>`, "Enregistrer", async x => { await A.agir({ action: "souvenir", id: s.id, texte: x.querySelector("#es-sv").value }); dessiner(); }); }
  if (c("[data-es-mdp]")) return X.fenetre("Choisir un nouveau mot de passe", "nouveau");
  if (c("[data-es-theme]")) { B.basculerTheme(); return dessiner(); }
  if (b = c("[data-es-sortir]")) { b.disabled = true; try { await (await C.charger()).auth.signOut({ scope: "local" }); } catch (e) { b.disabled = false; B.toast("La déconnexion n'a pas abouti. Réessayez."); } return; }
  if (b = c("[data-es-biens]")) return action(async () => { await contexte(b.dataset.esBiens); A.montrer("biens", "resultats"); versBiens(); });
  if (b = c("[data-es-montrer]")) { A.montrer(b.dataset.esMontrer, b.dataset.sous); return versBiens(); }
  if (c("[data-es-chercher]")) { A.chercher(); return versBiens(); }
  if (b = c("[data-es-etudier]")) return action(async () => { await contexte(b.dataset.projet); const id = b.dataset.esEtudier; await versBiens(); A.etudier(id); });
  if (b = c("[data-es-voir]")) return action(async () => { await contexte(b.dataset.projet); A.voir(b.dataset.esVoir); });
  if (c("[data-es-favoris]")) return A.relireFavoris();
  if (c("[data-es-analyses]")) return A.relireAnalyses();
  if (b = c("[data-es-garder]")) { b.disabled = true; await A.garder(b.dataset.esGarder, b.getAttribute("aria-pressed") !== "true", t => { message = t; }); return dessiner(); }
});
document.addEventListener("submit", async ev => {
  const f = ev.target; if (!page.contains(f)) return;
  if (f.matches("[data-es-dire]")) { ev.preventDefault(); const t = f.querySelector("input").value.trim(), p = f.dataset.esDire; if (!t) return; f.querySelector("input").value = ""; await aller(p ? "discussion/projet/" + p : "discussion"); if (etat === "pret") A.dire(t); }
  else if (f.matches("[data-es-retenir]")) { ev.preventDefault(); const i = f.querySelector("input"), t = i.value.trim(), b = f.querySelector("button"); if (!t || b.disabled) return; b.disabled = true; i.value = ""; try { await A.agir({ action: "souvenir", projet: f.dataset.esRetenir || undefined, texte: t }); } catch (e) { B.toast(e.message); } dessiner(); }
  else if (f.matches("[data-es-profil]")) { ev.preventDefault(); const b = f.querySelector("[type=submit]"); b.disabled = true; try { await A.agir({ action: "compte", prenom: f.querySelector("#es-prenom").value, nom: f.querySelector("#es-nom").value }); B.toast("Profil enregistré."); } catch (e) { B.toast(e.message); } b.disabled = false; }
});
let minuteur = 0;
zone.addEventListener("input", ev => {
  if (ev.target.id !== "es-cherche") return; cherche = ev.target.value; trouvees = null; clearTimeout(minuteur); dessinerCote(); const q = cherche.trim(); if (q.length < 2) { trouvees = []; return dessinerCote(); }
  minuteur = setTimeout(async () => { let L = []; try { L = (await A.serveur({ action: "chercher", texte: q })).trouvees; } catch (e) {} if (cherche.trim() === q) { trouvees = L; dessinerCote(); } }, 300);
});
zone.addEventListener("toggle", ev => { if (ev.target.matches("[data-es-histo]") && ev.target.open && !(histo && histo.projet === route.id)) { ev.target.querySelector("div").innerHTML = `<p class="hint" role="status">Lecture…</p>`; lireHisto(); } }, true);
document.addEventListener("keydown", ev => {
  if (menu && (ev.key === "ArrowDown" || ev.key === "ArrowUp")) { ev.preventDefault(); const L = [...menu.children], i = L.indexOf(document.activeElement); L[(i + (ev.key === "ArrowDown" ? 1 : -1) + L.length) % L.length].focus(); return; }
  if (ev.key !== "Escape") return; if (menu) return fermerMenu(); if (!document.querySelector("#modal").hidden) return; if (zone.classList.contains("es-ouvert")) return tiroir(false); if (!volet.hidden) fermerVolet();
});
/* Clavier du téléphone : la page prend la hauteur réellement visible, et la barre du bas laisse sa place au message */
const estChamp = x => x && x.matches && x.matches("#as-texte,#es-texte");
if (racine.visualViewport) visualViewport.addEventListener("resize", () => { const v = visualViewport, petit = innerHeight - v.height > 120; if (petit) zone.style.setProperty("--es-h", v.height + "px"); else zone.style.removeProperty("--es-h"); });
zone.addEventListener("focusin", ev => { if (estChamp(ev.target) && matchMedia("(pointer:coarse)").matches) zone.classList.add("es-saisie"); });
zone.addEventListener("focusout", ev => { if (estChamp(ev.target)) setTimeout(() => { if (!estChamp(document.activeElement)) zone.classList.remove("es-saisie"); }, 120); });

let prevu = 0; racine.addEventListener("bilan-assistant", () => {
  if (prevu) return; prevu = setTimeout(() => {
    prevu = 0; const E = A.etat(); if (!E) return;
    if (route.page === "discussion" && !chat.hidden && E.conversation && route.id !== E.conversation.id) { route = { page: "discussion", id: E.conversation.id, sous: "" }; noterAdresse(route, true); try { localStorage.setItem(PAGE, adresse(route)); } catch (e) {} } // la discussion vient d'être enregistrée : son adresse la retrouve
    dessiner();
  }, 0);
});
racine.addEventListener("bilan-simulation", () => { if (ici()) aller("simulateur"); });
racine.addEventListener("bilan-connexion", ev => { if (ev.detail.mdp && ici() && etat === "pret") return; if (!ev.detail.fenetre) aller(ici() && (route.id || route.page === "portefeuille") ? route : "tableau", true); });
racine.addEventListener("bilan-deconnexion", () => { A.vider(); dossier = moi = histo = trouvees = null; cherche = ""; $("#es-cherche").value = ""; if (!volet.hidden) fermerVolet(); if (ici()) { route = { page: "tableau", id: "", sous: "" }; noterAdresse(route, true); etat = "connexion"; page.innerHTML = ""; dessiner(); } else etat = "vide"; });
racine.addEventListener("popstate", ev => { const r = lireRoute(ev.state && ev.state.espace) || lireRoute(location.hash); if (r) montrer(r); else if (!/^#./.test(location.hash) && ici()) montrer({ page: "simulateur" }); });
document.addEventListener("click", ev => { if (ici() && ev.target.closest && ev.target.closest("[data-mm]:not([data-mm=''])")) aller("simulateur"); });

C.ecrans.espace = { titre: "Votre espace immobilier", ouvrir: () => { B.fermer(); aller("tableau"); } };
C.ecrans.assistant = { titre: "Assistant immobilier", ouvrir: () => { B.fermer(); if (ici()) { etat = "vide"; preparer(route.page === "discussion" ? route : { page: "discussion", id: "", sous: "" }); } else ouvrirVolet(); } };
racine.BilanEspace = { aller, route: () => route, demander, menu: ouvrirMenu };
let der = null; try { der = localStorage.getItem(PAGE); } catch (e) {}
const depart = lireRoute(location.hash) || (/^#./.test(location.hash) ? null : lireRoute(der === "espace" ? "#/tableau" : der) || (C.connu() || conf.demo ? { page: "tableau", id: "", sous: "" } : null)); // un lien partagé ou un retour de connexion garde sa page
if (depart && depart.page !== "simulateur") { noterAdresse(depart, true); montrer(depart); }
})(typeof window === "undefined" ? {} : window);
