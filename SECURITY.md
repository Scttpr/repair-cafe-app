# Politique de sécurité

## Signaler une vulnérabilité

**N'ouvrez pas d'issue publique pour une vulnérabilité de sécurité.**

Merci de signaler toute vulnérabilité de manière confidentielle en utilisant
la fonction « Report a vulnerability » de l'onglet **Security** du dépôt
GitHub (avis de sécurité privé), ou à défaut par e-mail à l'adresse indiquée
dans le profil de l'organisation GitHub du projet.

Vous pouvez vous attendre à :

- une **réponse sous 7 jours** accusant réception de votre signalement ;
- un point régulier sur l'avancement du correctif ;
- une mention de votre nom dans les notes de version si vous le souhaitez
  (ou l'anonymat complet, au choix).

## Versions supportées

Seule la dernière version publiée sur la branche `main` reçoit des correctifs
de sécurité.

## Périmètre

L'application manipule des **données personnelles d'adhérents** (RGPD) :
membres, cotisations, dons. Les signalements concernant le contrôle d'accès,
les fuites de données, l'injection SQL, le CSRF/XSS ou la gestion de session
sont particulièrement bienvenus.

Quelques points d'attention connus (acceptés, documentés) :

- le rate limiting est **en mémoire** (par instance) : derrière un reverse
  proxy, configurez-le pour transmetter la vraie IP client ;
- les sessions utilisent des cookies `httpOnly` ; servez toujours l'application
  en **HTTPS** en production (`ORIGIN`/`APP_URL` doivent refléter l'URL publique).
