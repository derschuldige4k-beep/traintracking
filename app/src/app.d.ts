// Typen für SvelteKit: was der Server pro Anfrage über den Benutzer weiß.
declare global {
	namespace App {
		interface Locals {
			user: { id: number; username: string } | null;
			sessionId: string | null;
		}
	}
}

export {};
