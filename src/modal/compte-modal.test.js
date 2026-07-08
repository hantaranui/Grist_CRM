// Un client créé directement (bouton "+ Client") doit démarrer à l'étape "Contrat signé"
// du pipeline, pas à la première étape (réservée aux prospects).
import { describe, it, expect, beforeEach } from 'vitest';
import { createMockGrist } from '../../test/mock-grist.js';
import { openNewCompteModal } from './compte-modal.js';

describe('openNewCompteModal — statut par défaut selon le type', () => {
  beforeEach(() => {
    globalThis.grist = createMockGrist({});
  });

  it('un nouveau client démarre sur l’étape marquée "Contrat signé" (marksAsClient)', () => {
    openNewCompteModal('client');
    expect(document.getElementById('compte-status').value).toBe('signe');
  });

  it('un nouveau prospect démarre sur la première étape du pipeline', () => {
    openNewCompteModal('prospect');
    expect(document.getElementById('compte-status').value).toBe('nouveau');
  });
});
