const USER_UID = 'plugin::users-permissions.user';

export const USER_SAFE_POPULATE = {
  role: {
    fields: ['id', 'name', 'type'] as ('id' | 'name' | 'type')[],
  },
};

export async function findUserByIdOrDocumentId(
  strapi: any,
  identifier: string | number
): Promise<any | null> {
  if (identifier === undefined || identifier === null || identifier === '') {
    return null;
  }

  const asNumber = typeof identifier === 'number' ? identifier : Number(identifier);
  const where =
    Number.isInteger(asNumber) && asNumber > 0 && String(asNumber) === String(identifier).trim()
      ? { id: asNumber }
      : { documentId: String(identifier).trim() };

  return strapi.db.query(USER_UID).findOne({
    where,
    populate: ['role'],
  });
}
