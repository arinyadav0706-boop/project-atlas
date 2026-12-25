-- GL-14 / 01_authentication BR-1a: read-only check before or after the
-- case-insensitive sign-in change. Run against production with a read-only
-- role; it changes nothing.

-- 1. Accounts whose address differs only by letter case (sign-in refuses
--    these until an admin merges or deactivates the extra one).
SELECT lower(email) AS address, count(*) AS accounts,
       string_agg(id || CASE WHEN "isActive" THEN '' ELSE ' (deactivated)' END, ', ') AS ids
FROM users
GROUP BY lower(email)
HAVING count(*) > 1
ORDER BY address;

-- 2. Accounts stored with capitals (they keep working; listed for awareness).
SELECT id, email, "isActive", "createdAt"
FROM users
WHERE email <> lower(email)
ORDER BY "createdAt";
