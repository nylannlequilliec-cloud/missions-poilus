/* ============================================================
   Mission Poilus — Fiches clients
   SCHÉMA DU QUESTIONNAIRE (données pures, partagé preview + app)

   Chaque champ :
     id        identifiant de stockage
     label     libellé affiché
     type      text | textarea | tel | email | date | number | choice | multi | yesno | photo | signature
     options   (choice/multi) liste ou fonction (a, c) => liste
     other     (choice/multi) ajoute une saisie libre « Autre… »
     suggest   (text/textarea) réponses rapides : un tap ajoute / retire le texte
     when      (a, c) => bool  — condition d'affichage (a = animal, c = client ;
               pour une section client, a = c = client)
     half      demi-largeur (2 champs par ligne)
     req       obligatoire (bloque « Terminer »)
     key       important (fiche papier en fluo) : compté dans le taux de remplissage
     secret    donnée sensible : masquée à l'affichage, jamais synchronisée
     hint      aide courte
     auto      valeur par défaut à la création ('today')

   Les valeurs des champs masqués sont CONSERVÉES (un tap malheureux
   sur l'espèce ne détruit rien) ; elles sont simplement ignorées.
   ============================================================ */
(function (global) {
  'use strict';

  var isDog = function (a) { return a.espece === 'Chien'; };
  var isCat = function (a) { return a.espece === 'Chat'; };
  var isNac = function (a) { return a.espece === 'NAC'; };
  var nac = function (a, list) { return isNac(a) && list.indexOf(a.nacType) >= 0; };
  var isDogCat = function (a) { return isDog(a) || isCat(a); };
  var isFish = function (a) { return nac(a, ['Poisson']); };
  var notFish = function (a) { return !isFish(a); };
  var hasPuce = function (a) { return isDogCat(a) || nac(a, ['Furet', 'Lapin']); };
  var hasVaccin = function (a) { return isDogCat(a) || nac(a, ['Furet', 'Lapin']); };
  var hasAntipara = function (a) { return isDogCat(a) || nac(a, ['Furet', 'Lapin']); };
  var hasLitiere = function (a) { return isCat(a) || nac(a, ['Lapin', 'Furet']); };
  var hasChaleurs = function (a) { return a.sterilise === 'Non' && a.sexe === 'Femelle' && (isDogCat(a) || nac(a, ['Furet'])); };
  var hasService = function (c, s) { return (c.services || []).indexOf(s) >= 0; };

  /* ======================= CLIENT ======================= */
  var CLIENT_TOP = [
    {
      id: 'maitre', title: 'Propriétaire', icon: 'user',
      fields: [
        { id: 'nom', label: 'Nom', type: 'text', req: true, key: true, half: true, autocap: 'characters', ac: 'family-name' },
        { id: 'prenom', label: 'Prénom', type: 'text', key: true, half: true, autocap: 'words', ac: 'given-name' },
        { id: 'tel', label: 'Téléphone', type: 'tel', req: true, key: true, half: true, ac: 'tel' },
        { id: 'tel2', label: 'Autre téléphone', type: 'tel', half: true },
        { id: 'email', label: 'E-mail', type: 'email', key: true, ac: 'email', hint: 'Pour les e-mails d\'anniversaire et rappels.' },
        { id: 'adresse', label: 'Adresse postale', type: 'textarea', rows: 2, key: true, ac: 'street-address', placeholder: 'N°, rue\nCode postal, ville' }
      ]
    },
    {
      id: 'prestation', title: 'Prestation', icon: 'calendar-check',
      fields: [
        { id: 'services', label: 'Services souhaités', type: 'multi', key: true,
          options: ['Visites à domicile', 'Promenades', 'Taxi animalier', 'Livraison', 'Avant / après hospitalisation', 'Conseil assurance'] },
        { id: 'dateVisite', label: 'Visite de présentation', type: 'date', key: true, auto: 'today' },
        { id: 'du', label: 'Garde du', type: 'date', half: true },
        { id: 'au', label: 'au', type: 'date', half: true },
        { id: 'visitesJour', label: 'Passages par jour', type: 'choice', options: ['1', '2', '3', '4'],
          when: function (c) { return hasService(c, 'Visites à domicile'); } },
        { id: 'horairePassage', label: 'Horaires de passage souhaités', type: 'text',
          suggest: ['8h', '12h', '14h', '18h', '20h'] },
        { id: 'source', label: 'Comment nous a-t-il connus ?', type: 'choice', other: true,
          options: ['Google', 'Bouche-à-oreille', 'Vétérinaire', 'Facebook / Instagram', 'Flyer', 'Déjà client'] }
      ]
    }
  ];

  var CLIENT_BOTTOM = [
    {
      id: 'logement', title: 'Logement & accès', icon: 'house',
      fields: [
        { id: 'logement', label: 'Type de logement', type: 'choice', key: true, options: ['Appartement', 'Maison'] },
        { id: 'etage', label: 'Étage', type: 'choice', options: ['RDC', '1', '2', '3', '4', '5+'],
          when: function (c) { return c.logement === 'Appartement'; } },
        { id: 'ascenseur', label: 'Ascenseur', type: 'yesno', half: true,
          when: function (c) { return c.logement === 'Appartement' && c.etage && c.etage !== 'RDC'; } },
        { id: 'balcon', label: 'Extérieur', type: 'choice', options: ['Aucun', 'Balcon', 'Balcon sécurisé', 'Terrasse / jardin'],
          when: function (c) { return c.logement === 'Appartement'; } },
        { id: 'jardin', label: 'Jardin', type: 'choice', options: ['Non', 'Oui, clos', 'Oui, non clos'],
          when: function (c) { return c.logement === 'Maison'; } },
        { id: 'acces', label: 'Accès au logement', type: 'multi', key: true,
          options: ['Boîte à clé', 'Clés en ma possession', 'Clés cachées', 'Autre (voisin…)'] },
        { id: 'accesCode', label: 'Code de la boîte à clé', type: 'text', half: true, secret: true,
          when: function (c) { return (c.acces || []).indexOf('Boîte à clé') >= 0; } },
        { id: 'accesBoite', label: 'Où est la boîte ?', type: 'text', half: true,
          when: function (c) { return (c.acces || []).indexOf('Boîte à clé') >= 0; } },
        { id: 'accesCles', label: 'Repère des clés (n° d\'étiquette, nombre)', type: 'text',
          when: function (c) { return (c.acces || []).indexOf('Clés en ma possession') >= 0; } },
        { id: 'clesRemise', label: 'Clés reçues le', type: 'date', half: true,
          when: function (c) { return (c.acces || []).indexOf('Clés en ma possession') >= 0; } },
        { id: 'clesRetour', label: 'Clés rendues le', type: 'date', half: true,
          when: function (c) { return (c.acces || []).indexOf('Clés en ma possession') >= 0; } },
        { id: 'accesCachette', label: 'Où sont cachées les clés ?', type: 'text', secret: true,
          when: function (c) { return (c.acces || []).indexOf('Clés cachées') >= 0; } },
        { id: 'accesAutre', label: 'Qui ouvre ? (nom, téléphone)', type: 'text',
          when: function (c) { return (c.acces || []).indexOf('Autre (voisin…)') >= 0; } },
        { id: 'digicode', label: 'Digicode immeuble / portail', type: 'text', half: true, secret: true },
        { id: 'alarme', label: 'Alarme', type: 'yesno', half: true },
        { id: 'alarmeCode', label: 'Code / consigne de l\'alarme', type: 'text', secret: true, when: function (c) { return c.alarme === 'Oui'; } },
        { id: 'stationnement', label: 'Stationnement', type: 'text', placeholder: 'Où se garer ?' },
        { id: 'materiel', label: 'Où trouver le matériel ?', type: 'textarea', rows: 2,
          placeholder: 'Croquettes, laisse, sacs, litière, médicaments…' },
        { id: 'taches', label: 'Petits plus à faire', type: 'multi', other: true,
          options: ['Arroser les plantes', 'Relever le courrier', 'Ouvrir / fermer les volets', 'Sortir les poubelles', 'Allumer des lumières'] },
        { id: 'notesLogement', label: 'Consignes logement', type: 'textarea', rows: 2 }
      ]
    },
    {
      id: 'urgence', title: 'Urgences & accord', icon: 'shield-heart',
      fields: [
        { id: 'urgenceNom', label: 'Contact d\'urgence', type: 'text', half: true, key: true, placeholder: 'Nom (voisin, famille…)' },
        { id: 'urgenceTel', label: 'Son téléphone', type: 'tel', half: true, key: true },
        { id: 'soinsAutorises', label: 'Autorise les soins vétérinaires urgents en son absence ?', type: 'yesno', key: true },
        { id: 'plafond', label: 'Plafond de dépense sans accord (€)', type: 'number', half: true,
          when: function (c) { return c.soinsAutorises === 'Oui'; } },
        { id: 'vetoUrgence', label: 'Clinique de garde', type: 'text', half: true, placeholder: 'ex. Clinique de l\'Estuaire',
          when: function (c) { return c.soinsAutorises === 'Oui'; } },
        { id: 'consentEmail', label: 'Accepte de recevoir des e-mails de Mission Poilus (anniversaire, rappels, offres)', type: 'yesno', key: true },
        { id: 'consentSms', label: 'Accepte de recevoir des SMS / WhatsApp', type: 'yesno', key: true },
        { id: 'notesClient', label: 'Notes', type: 'textarea', rows: 2 },
        { id: 'signature', label: 'Signature du propriétaire', type: 'signature',
          hint: 'Le propriétaire certifie l\'exactitude des informations. Ses données restent sur ce téléphone et servent uniquement à la garde de ses animaux et, s\'il l\'accepte, à lui envoyer des nouvelles. Il peut demander leur modification ou suppression à tout moment.' }
      ]
    }
  ];

  /* ======================= ANIMAL ======================= */
  var ANIMAL = [
    {
      id: 'identite', title: 'Identité', icon: 'paw',
      fields: [
        { id: 'photo', label: 'Photo', type: 'photo' },
        { id: 'nom', label: 'Nom de l\'animal', type: 'text', req: true, key: true, autocap: 'words' },
        { id: 'espece', label: 'Espèce', type: 'choice', req: true, key: true, big: true, options: ['Chien', 'Chat', 'NAC'] },
        { id: 'nacType', label: 'Quel NAC ?', type: 'choice', other: true, key: true, when: isNac,
          options: ['Lapin', 'Cochon d\'Inde', 'Hamster / rat / souris', 'Furet', 'Oiseau', 'Poisson', 'Reptile'] },
        { id: 'sexe', label: 'Sexe', type: 'choice', key: true, options: ['Mâle', 'Femelle'], when: notFish },
        { id: 'race', label: 'Race', type: 'text', key: true, list: 'race', when: notFish },
        { id: 'robe', label: 'Couleur de la robe', type: 'choice', other: true, key: true, when: notFish,
          options: ['Noir', 'Blanc', 'Beige', 'Fauve', 'Roux', 'Gris', 'Tigré', 'Tricolore', 'Noir et blanc'] },
        { id: 'naissance', label: 'Date de naissance', type: 'date', half: true, key: true, hint: 'Pour lui souhaiter son anniversaire 🎂' },
        { id: 'ageApprox', label: 'Ou âge approximatif', type: 'text', half: true, placeholder: 'ex. 8 ans',
          when: function (a) { return !a.naissance; } },
        { id: 'categorie', label: 'Catégorie', type: 'choice', options: ['Non classé', '1re catégorie', '2e catégorie'], when: isDog,
          hint: 'Chiens catégorisés : permis de détention, muselière et laisse obligatoires dehors.' },
        { id: 'refuge', label: 'Recueilli d\'un refuge ?', type: 'yesno', key: true, half: true },
        { id: 'adoptionAge', label: 'À quel âge ?', type: 'text', half: true, placeholder: 'ex. 8 ans', when: function (a) { return a.refuge === 'Oui'; } },
        { id: 'adoption', label: 'Arrivé(e) dans la famille le', type: 'date', hint: 'Pour fêter son « adoptiversaire » 🏡' },
        { id: 'puce', label: 'N° de puce / tatouage', type: 'text', key: true, when: hasPuce, hint: 'Ou prendre en photo la carte I-CAD.' },
        { id: 'decede', label: 'Animal décédé', type: 'yesno', hint: 'Coupe les anniversaires et rappels pour cet animal.',
          when: function (a) { return !!a.nom; } }
      ]
    },
    {
      id: 'sante', title: 'Santé', icon: 'heart-pulse',
      fields: [
        { id: 'sterilise', label: 'Stérilisé(e) ?', type: 'yesno', key: true, half: true, when: function (a) { return isDogCat(a) || nac(a, ['Lapin', 'Furet', 'Cochon d\'Inde']); } },
        { id: 'sterilisation', label: 'Date de stérilisation', type: 'date', half: true, when: function (a) { return a.sterilise === 'Oui'; } },
        { id: 'chaleurs', label: 'Dernières chaleurs', type: 'date', half: true, key: true, when: hasChaleurs },
        { id: 'vaccinNom', label: 'Vaccins', type: 'multi', other: true, key: true, when: hasVaccin,
          options: function (a) {
            if (isDog(a)) return ['CHPPiL (classique)', 'Toux du chenil', 'Rage', 'Leishmaniose'];
            if (isCat(a)) return ['Typhus / Coryza', 'Leucose', 'Rage'];
            if (nac(a, ['Lapin'])) return ['Myxomatose', 'VHD / RHDV2'];
            return ['Maladie de Carré', 'Rage'];
          } },
        { id: 'vaccinDate', label: 'Dernier vaccin le', type: 'date', half: true, key: true, when: hasVaccin },
        { id: 'vaccinRappel', label: 'Prochain rappel le', type: 'date', half: true, when: hasVaccin,
          hint: 'Lu sur le carnet. Vide = 1 an après le dernier.' },
        { id: 'antiparasite', label: 'Anti-puces / tiques', type: 'text', half: true, key: true, when: hasAntipara,
          suggest: ['NexGard', 'Bravecto', 'Simparica', 'Frontline', 'Advocate', 'Seresto'] },
        { id: 'antiparasiteDate', label: 'Dernière prise', type: 'date', half: true, when: hasAntipara },
        { id: 'antiparasiteFreq', label: 'Fréquence anti-puces', type: 'choice', other: true, when: hasAntipara,
          options: ['Tous les mois', 'Tous les 3 mois', 'Tous les 6 mois'] },
        { id: 'vermifuge', label: 'Vermifuge', type: 'text', half: true, when: hasAntipara,
          suggest: ['Milbemax', 'Drontal', 'Milpro', 'Profender', 'NexGard Spectra'] },
        { id: 'vermifugeDate', label: 'Dernière prise', type: 'date', half: true, when: hasAntipara },
        { id: 'vermifugeFreq', label: 'Fréquence vermifuge', type: 'choice', other: true, when: hasAntipara,
          options: ['Tous les mois', 'Tous les 3 mois', 'Tous les 6 mois'] },
        { id: 'veto', label: 'Vétérinaire habituel', type: 'text', half: true, key: true, placeholder: 'Dr …, ville' },
        { id: 'vetoTel', label: 'Tél. vétérinaire', type: 'tel', half: true },
        { id: 'assurance', label: 'Assurance santé animale ?', type: 'choice', options: ['Oui', 'Non', 'Ne sait pas'],
          hint: 'Non / ne sait pas → proposer notre conseil assurance.' },
        { id: 'traitement', label: 'Traitement médicamenteux ?', type: 'yesno', key: true, half: true },
        { id: 'soin', label: 'Soin à faire ?', type: 'yesno', key: true, half: true },
        { id: 'traitementDetail', label: 'Médicament, dose, horaires', type: 'textarea', rows: 2,
          when: function (a) { return a.traitement === 'Oui'; }, placeholder: 'ex. Metacam 1 dose le matin dans la pâtée' },
        { id: 'soinDetail', label: 'Quel soin, comment ?', type: 'textarea', rows: 2, when: function (a) { return a.soin === 'Oui'; },
          placeholder: 'Collyre, pansement, injection…' },
        { id: 'particularites', label: 'Particularités', type: 'multi', other: true, key: true,
          options: ['Surdité', 'Malvoyant', 'Boiterie', 'Senior', 'Diabète', 'Allergie', 'Cardiaque', 'Épilepsie'] }
      ]
    },
    {
      id: 'repas', title: 'Repas', icon: 'bowl-food',
      fields: [
        { id: 'aliment', label: 'Type d\'alimentation', type: 'multi', other: true, key: true,
          options: function (a) {
            return isNac(a) ? ['Granulés', 'Foin', 'Légumes frais', 'Graines', 'Insectes', 'Paillettes'] : ['Croquettes', 'Pâtée', 'Ration ménagère', 'BARF'];
          } },
        { id: 'alimentMarque', label: 'Marque / référence', type: 'text', placeholder: 'ex. Neutered Small Dog' },
        { id: 'repas', label: 'Horaires et dosages', type: 'textarea', rows: 2, key: true,
          suggest: ['1 dose matin', '1 dose soir', 'à volonté', 'avec la mesure', 'eau fraîche à changer'] },
        { id: 'conditionsRepas', label: 'Conditions avant le repas', type: 'text', key: true, placeholder: 'ex. assis, attendre le signal' },
        { id: 'table', label: 'Friandises / restes autorisés ?', type: 'choice', options: ['Non', 'Un peu', 'Oui'], when: notFish },
        { id: 'allergiesAlim', label: 'Allergies / interdits alimentaires', type: 'text', when: notFish }
      ]
    },
    {
      id: 'sorties', title: 'Sorties', icon: 'person-walking',
      when: function (a) { return isDogCat(a) || nac(a, ['Lapin', 'Furet', 'Cochon d\'Inde', 'Hamster / rat / souris', 'Oiseau', 'Autre…']) || (isNac(a) && !a.nacType); },
      fields: [
        /* Chien */
        { id: 'promenade', label: 'Promenades à prévoir ?', type: 'yesno', key: true, when: isDog,
          hint: 'Rempli automatiquement si le service « Promenades » est coché.' },
        { id: 'sorties', label: 'Horaires des sorties', type: 'multi', other: true, key: true, when: isDog,
          options: ['Matin', 'Midi', 'Après-midi', 'Soir'] },
        { id: 'promenadeDuree', label: 'Durée de promenade', type: 'choice', when: function (a) { return isDog(a) && a.promenade === 'Oui'; },
          options: ['15 min', '30 min', '45 min', '1 h et +'] },
        { id: 'laisse', label: 'Difficile à tenir en laisse ?', type: 'choice', key: true, options: ['Non', 'Un peu', 'Oui'], when: isDog },
        { id: 'equipement', label: 'Équipement', type: 'multi', when: isDog, options: ['Collier', 'Harnais', 'Muselière', 'Longe'] },
        { id: 'liberte', label: 'Peut être lâché sans laisse ?', type: 'choice', when: isDog, options: ['Jamais', 'En zone sûre'] },
        /* Chat */
        { id: 'sortieChat', label: 'A-t-il le droit de sortir ?', type: 'choice', key: true, when: isCat,
          options: ['Non, intérieur', 'Oui, librement', 'Oui, la journée', 'En harnais'] },
        { id: 'sortieHoraires', label: 'Horaires de sortie / rentrée', type: 'text',
          when: function (a) { return isCat(a) && a.sortieChat && a.sortieChat !== 'Non, intérieur'; } },
        { id: 'chatiere', label: 'Chatière', type: 'yesno', when: isCat },
        /* NAC */
        { id: 'sortieCage', label: 'Sorties hors de l\'habitat ?', type: 'yesno', when: isNac },
        { id: 'sortieCageDetail', label: 'Où, combien de temps ?', type: 'text', when: function (a) { return isNac(a) && a.sortieCage === 'Oui'; } }
      ]
    },
    {
      id: 'maison', title: 'À la maison', icon: 'house-chimney',
      fields: [
        { id: 'litiere', label: 'Emplacement de la litière', type: 'text', half: true, key: true, when: hasLitiere },
        { id: 'litiereFreq', label: 'Changement litière', type: 'choice', key: true, when: hasLitiere,
          options: ['À chaque passage', 'Tous les jours', '2× / semaine', '1× / semaine'] },
        { id: 'habitat', label: 'Habitat', type: 'choice', other: true, when: isNac,
          options: ['Cage', 'Enclos', 'Terrarium', 'Aquarium', 'Volière', 'En liberté'] },
        { id: 'habitatEntretien', label: 'Entretien de l\'habitat', type: 'text', when: isNac, placeholder: 'Quoi, quand, avec quel produit ?' },
        { id: 'habitatReglages', label: 'Réglages (température, lampe, filtre…)', type: 'text',
          when: function (a) { return nac(a, ['Reptile', 'Poisson', 'Oiseau']); } },
        { id: 'brossage', label: 'Brossage', type: 'choice', key: true, when: notFish,
          options: ['Apprécié', 'Toléré', 'Non apprécié', 'Pas nécessaire'] },
        { id: 'brossageFreq', label: 'Fréquence du brossage', type: 'text', placeholder: 'ex. tous les jours',
          when: function (a) { return a.brossage === 'Apprécié' || a.brossage === 'Toléré'; } },
        { id: 'couchage', label: 'Couchage (où, sur quoi ?)', type: 'text', key: true, when: isDogCat,
          suggest: ['sur le lit', 'dans son panier', 'sur le canapé', 'dans sa caisse', 'au salon'] },
        { id: 'interdits', label: 'Interdictions', type: 'multi', other: true, key: true, when: isDogCat,
          options: ['Canapé', 'Lit', 'Étage', 'Chambres', 'Cuisine', 'Réclamer à table'] }
      ]
    },
    {
      id: 'comportement', title: 'Comportement', icon: 'face-smile',
      fields: [
        { id: 'humains', label: 'Avec les humains', type: 'multi', other: true, key: true, when: notFish,
          options: ['Joueur', 'Sociable', 'Doux', 'Câlin', 'Indépendant', 'Craintif', 'Méfiant', 'Peut mordre / griffer'] },
        { id: 'enfants', label: 'Avec les enfants', type: 'choice', other: true, key: true, when: notFish,
          options: ['Les adore', 'Indifférent', 'Craintif', 'À éviter'] },
        { id: 'congeneres', label: 'Avec ses congénères', type: 'multi', other: true, key: true, when: isDogCat,
          options: function (a) {
            return isDog(a) ? ['Joue avec tous', 'Peur des gros chiens', 'Joue avec les petits', 'Réactif', 'Dominant', 'Dominé']
                            : ['Sociable', 'Tolérant', 'Territorial', 'Dominant', 'Dominé'];
          } },
        { id: 'autresAnimaux', label: 'Avec les autres espèces', type: 'multi', other: true, key: true, when: notFish,
          options: function (a) {
            if (isCat(a)) return ['OK avec les chiens', 'Chasse oiseaux / rongeurs', 'Pas de souci'];
            if (isDog(a)) return ['OK avec les chats', 'Chasse les chats', 'OK oiseaux / rongeurs', 'Pas de souci'];
            return ['Craintif des chiens / chats', 'Habitué aux chiens / chats', 'Pas de souci'];
          } },
        { id: 'jeux', label: 'Jeux', type: 'text', key: true, when: notFish,
          suggest: ['aime jouer', 'balle', 'peluche', 'plumeau', 'cordes', 'joue peu'] },
        { id: 'voiture', label: 'En voiture', type: 'multi', key: true, when: notFish,
          options: ['Calme', 'Agité', 'Malade', 'Siège arrière', 'Dans sa caisse', 'Dans le coffre'] },
        { id: 'seul', label: 'Peut rester seul', type: 'choice', key: true, when: notFish,
          options: ['Moins d\'1 h', '2 h', '4 h', 'La journée', 'Difficilement'] },
        { id: 'fugue', label: 'Tendance à fuguer', type: 'yesno', key: true, half: true, when: notFish },
        { id: 'aboiement', label: 'Aboiements', type: 'choice', key: true, when: isDog,
          options: ['Non', 'Si on sonne', 'Quand il est seul', 'Souvent'] },
        { id: 'abime', label: 'Tendance à abîmer', type: 'text', key: true, when: notFish,
          suggest: ['non', 'son panier', 'les coussins', 'les chaussures', 'griffe le canapé'] },
        { id: 'rituels', label: 'Rituels particuliers', type: 'textarea', rows: 2, key: true, when: notFish,
          suggest: ['me suit partout', 'câlin avant de dormir', 'friandise au retour', 'radio allumée'] },
        { id: 'craintes', label: 'Craintes', type: 'multi', other: true, key: true, when: notFish,
          options: ['Pétards', 'Orage', 'Aspirateur', 'Inconnus', 'Skates / vélos / motos', 'Véhicules', 'Bruits forts'] },
        { id: 'notes', label: 'Divers', type: 'textarea', rows: 2 }
      ]
    }
  ];

  var LISTS = {
    race: {
      Chien: ['Croisé', 'Labrador', 'Golden Retriever', 'Berger australien', 'Berger allemand', 'Border Collie', 'Jack Russell',
        'Chihuahua', 'Yorkshire', 'Bichon', 'Caniche', 'Cavalier King Charles', 'Bouledogue français', 'Shih Tzu',
        'Beagle', 'Cocker', 'Teckel', 'Spitz', 'Ratier', 'Staffie', 'Malinois', 'Épagneul breton', 'Husky', 'Carlin', 'Lhassa Apso'],
      Chat: ['Européen', 'Croisé', 'Maine Coon', 'Persan', 'Sacré de Birmanie', 'British Shorthair', 'Chartreux',
        'Ragdoll', 'Siamois', 'Bengal', 'Norvégien', 'Sphynx'],
      NAC: ['Bélier', 'Nain', 'Angora', 'Rex', 'Calopsitte', 'Perruche', 'Canari', 'Gecko', 'Python', 'Tortue']
    }
  };

  function resolveOptions(f, a, c) {
    return typeof f.options === 'function' ? f.options(a || {}, c || {}) : (f.options || []);
  }
  function visible(def, data, ctx) {
    if (!def.when) return true;
    try { return !!def.when(data || {}, ctx || data || {}); } catch (e) { return true; }
  }
  function filled(v) { return v != null && v !== '' && !(Array.isArray(v) && !v.length); }

  /* Stats d'une section : champs importants visibles renseignés, obligatoires manquants */
  function sectionStats(sec, data, ctx) {
    var key = 0, keyDone = 0, missing = [];
    sec.fields.forEach(function (f) {
      if (!visible(f, data, ctx)) return;
      if (f.key) { key++; if (filled(data[f.id])) keyDone++; }
      if (f.req && !filled(data[f.id])) missing.push(f);
    });
    return { key: key, keyDone: keyDone, missing: missing };
  }

  function clientSections() { return CLIENT_TOP.concat(CLIENT_BOTTOM); }

  /* Taux de remplissage global (champs importants) */
  function completion(client) {
    var t = 0, d = 0;
    clientSections().forEach(function (s) { var st = sectionStats(s, client, client); t += st.key; d += st.keyDone; });
    (client.animaux || []).forEach(function (a) {
      ANIMAL.forEach(function (s) {
        if (!visible(s, a, client)) return;
        var st = sectionStats(s, a, client); t += st.key; d += st.keyDone;
      });
    });
    return t ? Math.round(d * 100 / t) : 0;
  }

  /* Champs obligatoires manquants (bloque « Terminer ») */
  function missingRequired(client) {
    var out = [];
    clientSections().forEach(function (s) { sectionStats(s, client, client).missing.forEach(function (f) { out.push({ sec: s, f: f }); }); });
    (client.animaux || []).forEach(function (a, i) {
      ANIMAL.forEach(function (s) {
        if (!visible(s, a, client)) return;
        sectionStats(s, a, client).missing.forEach(function (f) { out.push({ sec: s, f: f, animal: i }); });
      });
    });
    return out;
  }

  /* Liste des champs secrets (exclus de toute synchronisation) */
  function secretIds() {
    var ids = [];
    clientSections().concat(ANIMAL).forEach(function (s) { s.fields.forEach(function (f) { if (f.secret) ids.push(f.id); }); });
    return ids;
  }

  /* Texte lisible d'une valeur (choix « Autre… » remplacé par la précision) */
  function display(f, data) {
    var v = data[f.id];
    if (!filled(v)) return '';
    var other = data[f.id + 'Autre'];
    if (Array.isArray(v)) return v.map(function (x) { return x === 'Autre…' ? (other || 'Autre') : x; }).join(', ');
    if (v === 'Autre…') return other || 'Autre';
    if (f.type === 'date') { var p = String(v).split('-'); return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0] : v; }
    if (f.id === 'plafond') return v + ' €';
    return String(v);
  }

  global.MP_SCHEMA = {
    CLIENT_TOP: CLIENT_TOP, CLIENT_BOTTOM: CLIENT_BOTTOM, ANIMAL: ANIMAL, LISTS: LISTS,
    clientSections: clientSections, visible: visible, filled: filled, resolveOptions: resolveOptions,
    sectionStats: sectionStats, completion: completion, missingRequired: missingRequired,
    secretIds: secretIds, display: display,
    is: { dog: isDog, cat: isCat, nac: isNac, fish: isFish, hasVaccin: hasVaccin, hasAntipara: hasAntipara }
  };
})(typeof window !== 'undefined' ? window : globalThis);
