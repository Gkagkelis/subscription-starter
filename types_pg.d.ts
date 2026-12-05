// Τύποι για το 'pg' (χρησιμοποιείται μόνο στο εργαλείο διαχειριστή Hyperadar)
declare module 'pg' {
  export class Client {
    constructor(config: { connectionString: string; ssl?: { rejectUnauthorized: boolean } });
    connect(): Promise<void>;
    query(sql: string): Promise<any>;
    end(): Promise<void>;
  }
}
