// Perfis de acesso do painel. Cada perfil é uma lista de permissões; as
// funções conferem a permissão, nunca o nome do perfil. Para criar um perfil
// novo (ex.: "Revisor") ou liberar algo novo, basta mexer neste arquivo.

const PERMISSIONS = {
  POSTS_READ_ANY: 'posts.read.any',       // ver posts de qualquer pessoa
  POSTS_WRITE_OWN: 'posts.write.own',     // criar e editar os próprios rascunhos
  POSTS_WRITE_ANY: 'posts.write.any',     // editar qualquer post, inclusive publicado
  POSTS_PUBLISH: 'posts.publish',         // publicar, agendar, despublicar e arquivar
  POSTS_DELETE: 'posts.delete',           // excluir posts
  CATEGORIES_MANAGE: 'categories.manage', // criar, editar e excluir categorias
  MEDIA_UPLOAD: 'media.upload',           // enviar imagens
  MEDIA_DELETE: 'media.delete',           // excluir imagens da biblioteca
  TEAM_MANAGE: 'team.manage',             // criar acessos, trocar perfil, bloquear
  AUDIT_READ: 'audit.read',               // ver o histórico de ações
};

const ALL = Object.values(PERMISSIONS);

const ROLES = {
  ADMIN: {
    label: 'Administrador',
    description: 'Acesso total, inclusive equipe e histórico.',
    permissions: ALL,
  },
  EDITOR: {
    label: 'Editor',
    description: 'Escreve, revisa e publica qualquer post; organiza categorias e imagens.',
    permissions: [
      PERMISSIONS.POSTS_READ_ANY,
      PERMISSIONS.POSTS_WRITE_OWN,
      PERMISSIONS.POSTS_WRITE_ANY,
      PERMISSIONS.POSTS_PUBLISH,
      PERMISSIONS.POSTS_DELETE,
      PERMISSIONS.CATEGORIES_MANAGE,
      PERMISSIONS.MEDIA_UPLOAD,
      PERMISSIONS.MEDIA_DELETE,
    ],
  },
  AUTHOR: {
    label: 'Autor',
    description: 'Escreve os próprios posts e envia para revisão; não publica.',
    permissions: [
      PERMISSIONS.POSTS_WRITE_OWN,
      PERMISSIONS.MEDIA_UPLOAD,
    ],
  },
};

const ROLE_KEYS = Object.keys(ROLES);

function permissionsFor(role) {
  return ROLES[role] ? ROLES[role].permissions.slice() : [];
}

function can(role, permission) {
  return permissionsFor(role).indexOf(permission) !== -1;
}

function roleList() {
  return ROLE_KEYS.map((key) => ({
    key,
    label: ROLES[key].label,
    description: ROLES[key].description,
  }));
}

module.exports = {
  PERMISSIONS,
  ROLES,
  ROLE_KEYS,
  permissionsFor,
  can,
  roleList,
};
