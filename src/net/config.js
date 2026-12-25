/* Сервер знайомства для гри без класного сервера.
   null — безкоштовний відкритий сервер PeerJS (0.peerjs.com), обліковий запис не потрібен.
   Свій: { host: 'peer.example.com', port: 443, path: '/', secure: true }. Запуск: npx peer --port 9000 */
export const PEER = null;
/* База профілів і журналу (Supabase, таблиці guta_*). Ключ відкритий і може лежати в коді: самі таблиці закриті,
   гра ходить лише через функції guta_pub, guta_teach і guta_adm. null — журнал без бази: на класному сервері або в браузері. */
export const CLOUD = { url: 'https://yhekszqxheljbxoucalt.supabase.co', key: 'sb_publishable_knHTxZLX-Ucg0WtnfP0RTw_ytJ2Dyoa' };
