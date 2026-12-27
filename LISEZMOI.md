# Chrono SPL 3.4

## Nouveau en 3.3
- Saisie chrono regroupée par semaine civile (lundi 0 h à dimanche 24 h), avec conduite 56 h, conduite 2 semaines 90 h,
  service hebdomadaire et moyenne du trimestre.
- Moyenne du trimestre : 53 h (grand routier) ou 50 h (courte distance) x nombre de semaines du trimestre civil.
  Une semaine à cheval sur deux trimestres est rattachée à celui de son jeudi. Les absences ne sont pas comptées.

## Nouveau en 3.2
Dans la saisie chrono, chaque repos s'affiche sous la journée qu'il précède : journalier ou hebdomadaire, normal ou réduit,
compensation et compteur des repos journaliers réduits (remis à 0 après un repos hebdomadaire).
Mise à jour : remplacez les fichiers à la même adresse, puis ouvrez l'application deux fois. Vos données sont conservées.

## Passer de la v2.6 à la 3.1
- Exportez d'abord une sauvegarde JSON dans la v2.6, puis restaurez-la dans la 3.1 (Réglages).
- Si la 3.1 remplace la v2.6 à la même adresse, les amplitudes sont reprises automatiquement.
- Non reprise : montants de frais personnalisés (le barème conventionnel s'applique), majorations réglables de nuit / dimanche / fériés,
  jours fériés supplémentaires, filtre de période personnalisée.

## Installer sur votre téléphone
Une PWA doit être servie en HTTPS. Ouvrir index.html depuis le téléphone ne suffit pas.
1. Décompressez le zip.
2. Sur https://app.netlify.com/drop, déposez le dossier chrono-spl-pwa (créez un compte gratuit pour garder le site). GitHub Pages convient aussi.
3. Ouvrez l'adresse obtenue sur le téléphone.
   - Android (Chrome) : menu ⋮ > Installer l'application.
   - iPhone (Safari) : Partager > Sur l'écran d'accueil.

Vos données restent sur le téléphone. Exportez une sauvegarde régulièrement (Réglages).

## Hypothèses de calcul (à vérifier avec votre bulletin)
- Transport de marchandises, plus de 3,5 t, un seul conducteur. Le double équipage, le ferry et le train ne sont pas gérés.
- Tout temps non saisi est du repos.
- Une journée se termine après 9 h de repos.
- Service = conduite + travail + disponibilité (option). Limite 12 h, ou 10 h si travail entre 0 h et 5 h.
- Frais (lecture du protocole) : repas si l'amplitude couvre 11 h 45-14 h 15 ou 18 h 45-21 h 15 ; casse-croûte coché d'office si début avant 5 h (décochable) ;
  repas unique de nuit si 4 h de service entre 22 h et 7 h, sans repas, casse-croûte ni grand déplacement le même jour ; découcher selon la case cochée. Autres montants : champ « Autres frais ».
- Nuit : 20 % du taux d'embauche 150M, de 21 h à 6 h.
- Dimanches et fériés : indemnité forfaitaire selon la durée (moins de 3 h, ou 3 h et plus). 1er mai : +100 %.
- Barèmes de décembre 2026 et janvier 2027 appliqués par date. Les accords du 3 novembre 2026 ne s'imposent pas
  forcément à votre employeur tant qu'ils ne sont pas étendus.
- Le net est une estimation avec un taux de cotisations réglable.

## Mettre à jour les barèmes
En haut de engine.js. Changez ensuite le numéro CACHE dans sw.js.
Tests : node tests.js
