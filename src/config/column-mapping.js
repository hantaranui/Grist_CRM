// Mapping champ logique -> nom de colonne Grist réel (cf. GUIDE_MAPPING.md).
// Mutée en place (columnMapping.comptes.name = 'AutreColonne') par
// loadColumnMapping() lorsque CRM_Configuration remappe des colonnes —
// jamais réaffectée dans son ensemble, donc sûre à partager entre modules.

export var columnMapping = {
  comptes: {
    name: 'Nom',
    type: 'Type',
    status: 'Statut',
    priority: 'Priorite',
    responsible: 'Responsable',
    amount: 'Montant',
    contractsTotal: 'Total_Contrats',
    nextAction: 'Prochaine_Action',
    nextActionDate: 'Date_Prochaine_Action',
    relanceDate: 'Date_Relance',
    category: 'Categorie',
    tag: 'Tag',
    description: 'Description',
    createdAt: 'Cree_Le',
    website: 'Site_Web',
    addressStreet: 'Adresse_Rue',
    addressZip: 'Adresse_Code_Postal',
    addressCity: 'Adresse_Ville'
  },
  contacts: {
    name: 'Nom',
    email: 'Email',
    phone: 'Telephone',
    role: 'Fonction',
    isPrimary: 'Principal',
    consent: 'RGPD_Consentement',
    consentDate: 'RGPD_Date_Consentement'
  },
  contrats: {
    label: 'Intitule',
    amount: 'Montant',
    status: 'Statut',
    startDate: 'Date_Debut',
    endDate: 'Date_Fin'
  },
  equipe: {
    name: 'Nom',
    email: 'Email',
    role: 'Role'
  }
};
