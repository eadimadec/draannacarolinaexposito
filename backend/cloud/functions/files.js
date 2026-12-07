// O Parse Server aceita envios em /files de qualquer pessoa por padrão, sem
// conferir tipo nem tamanho. Aqui fechamos esse caminho: imagens do blog só
// entram pela função painel-media-upload, que confere login, permissão,
// formato real do arquivo e tamanho, e grava com a master key.
function blockUploads(req) {
  if (!req.master) {
    throw new Parse.Error(Parse.Error.OPERATION_FORBIDDEN, 'Envio de arquivos não é permitido.');
  }
}

// Parse Server até a versão 6 usa beforeSaveFile; da 7 em diante,
// beforeSave(Parse.File). A versão depende do plano na Back4App.
if (typeof Parse.Cloud.beforeSaveFile === 'function') {
  Parse.Cloud.beforeSaveFile(blockUploads);
} else {
  Parse.Cloud.beforeSave(Parse.File, blockUploads);
}
