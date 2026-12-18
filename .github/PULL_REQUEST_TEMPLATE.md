## Description

Décrivez le changement en quelques phrases. Référencez l'issue associée
le cas échéant (`Closes #12`).

## Type de changement

- [ ] Correction de bug
- [ ] Nouvelle fonctionnalité
- [ ] Changement cassant (breaking change)
- [ ] Documentation

## Checklist

- [ ] `npm run check` passe (0 erreur, 0 warning)
- [ ] `npm run test` passe
- [ ] `npm run build` passe
- [ ] J'ai ajouté/mis à jour les tests unitaires couvrant ce changement
- [ ] Si le schéma DB a changé : une **nouvelle** migration a été générée
      (`npm run db:generate`), sans modifier les migrations existantes
- [ ] Aucune donnée personnelle ni secret dans le diff
- [ ] J'ai mis à jour le CHANGELOG.md (section « Non publié »)

## Captures d'écran

Si le changement touche l'interface, ajoutez des captures avant/après.
