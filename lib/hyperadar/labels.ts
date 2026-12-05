// Ελληνικές ετικέτες για τα πεδία εγγραφής (κοινές για admin & email ειδοποίησης)
export const ROLE: Record<string, string> = { brand: 'Brand / εταιρεία', agency: 'Διαφημιστική / agency', creator: 'Creator / influencer', consultant: 'Σύμβουλος / ερευνητής', media: 'ΜΜΕ', student: 'Φοιτητής / ακαδημαϊκός', other: 'Άλλο' };
export const PURPOSE: Record<string, string> = { product: 'Νέο προϊόν / λανσάρισμα', research: 'Έρευνα αγοράς', campaign: 'Καμπάνια / διαφήμιση', content: 'Περιεχόμενο / κανάλι', pricing: 'Τιμολόγηση', academic: 'Ακαδημαϊκή χρήση', curious: 'Απλώς περιέργεια' };
export const SOURCE: Record<string, string> = { viewscope: 'viewscope.gr', social: 'Social media', referral: 'Σύσταση', search: 'Αναζήτηση', event: 'Εκδήλωση / παρουσίαση', other: 'Άλλο' };
export const lbl = (m: Record<string, string>, k?: string | null) => (k ? m[k] ?? k : '—');
