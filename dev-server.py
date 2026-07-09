#!/usr/bin/env python3
# Serveur de dev local pour le widget (remplace `python3 -m http.server 8092`).
# Ajoute des en-têtes no-cache sur toutes les réponses : sans ça, le navigateur peut
# continuer à afficher une ancienne version d'index.html/widget.js même après un
# redémarrage du serveur et un rechargement de la page.

import http.server
import sys

PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8092


class NoCacheHandler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header('Cache-Control', 'no-cache, no-store, must-revalidate')
        self.send_header('Pragma', 'no-cache')
        self.send_header('Expires', '0')
        super().end_headers()


if __name__ == '__main__':
    http.server.test(HandlerClass=NoCacheHandler, port=PORT)
