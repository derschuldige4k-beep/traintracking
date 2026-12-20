// Minimale Typen für die genutzten Funktionen von web-push
declare module 'web-push' {
	type Subscription = { endpoint: string; keys: { p256dh: string; auth: string } };
	type Options = {
		TTL?: number;
		urgency?: 'very-low' | 'low' | 'normal' | 'high';
		topic?: string;
		vapidDetails?: { subject: string; publicKey: string; privateKey: string };
	};
	export function generateVAPIDKeys(): { publicKey: string; privateKey: string };
	export function generateRequestDetails(sub: Subscription, payload: string, options?: Options): { method: string; headers: Record<string, string | number>; body: Buffer; endpoint: string };
}
