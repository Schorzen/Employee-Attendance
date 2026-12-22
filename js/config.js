// ======================================================================
//  App settings — edit these, then commit.
//  The publishable/anon key is SAFE to put here: it is public by design.
//  Your data is protected by the Row Level Security rules in supabase/schema.sql.
//  NEVER put the "service_role" / secret key in this file.
// ======================================================================
export const SUPABASE_URL = 'https://acswffglpevchssuwjhw.supabase.co';
export const SUPABASE_ANON_KEY = 'sb_publishable_Ou2IF7ldaoRYAwD1gGH7Rg_KNuQ-Bok';

export const SETTINGS = {
  companyName: 'Barangay Talisay',
  // Printed on the ID cards
  org: {
    country: 'Republic of the Philippines',
    province: 'Province of Cebu',
    municipality: 'Municipality of Santa Fe',
    name: 'BARANGAY TALISAY',
    address: 'Barangay Talisay, Santa Fe, Cebu',
    signatory: 'HON. ROGELITO G. CABRERA',
    signatoryTitle: 'Punong Barangay',
  },
};
