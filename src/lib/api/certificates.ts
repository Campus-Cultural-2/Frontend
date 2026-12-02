import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';
import { z } from 'zod';

import { request } from './client';
import { API_BASE_URL } from './core';
import { ApiError, parseApiErrorBody } from './errors';
import { getValidAuthSession } from './session';
import { certificateIssueResultSchema, certificateSchema } from './schemas';

// Lança os certificados dos alunos elegíveis do evento (professor responsável ou admin).
export async function issueEventCertificates(eventId: number) {
  return request(
    `/events/${eventId}/certificates`,
    { method: 'POST' },
    certificateIssueResultSchema,
  );
}

// Certificados do aluno logado.
export async function listMyCertificates() {
  return request('/certificates/me', undefined, z.array(certificateSchema));
}

// Certificado do aluno logado em um evento. Nulo enquanto ainda não foi lançado.
export async function getMyEventCertificate(eventId: number) {
  try {
    return await request(`/events/${eventId}/certificates/me`, undefined, certificateSchema);
  } catch (error) {
    if (error instanceof ApiError && error.code === 'certificate_not_found') return null;
    throw error;
  }
}

// Baixa o PDF do certificado. No navegador o arquivo é salvo pelo download
// normal; no celular ele é gravado e abre a folha de compartilhar, de onde o
// aluno salva em Arquivos ou envia por e-mail/WhatsApp.
export async function downloadCertificatePdf(certificateId: number, filename: string) {
  const { token } = await getValidAuthSession();
  const url = `${API_BASE_URL}/certificates/${certificateId}/pdf`;
  const headers = { Accept: 'application/pdf', Authorization: `Bearer ${token}` };

  if (Platform.OS === 'web') {
    let response: Response;
    try {
      response = await fetch(url, { headers });
    } catch {
      throw new Error('Não foi possível conectar ao serviço. Verifique sua conexão e tente novamente.');
    }
    if (!response.ok) throw await pdfError(response);

    const objectUrl = URL.createObjectURL(await response.blob());
    const link = document.createElement('a');
    link.href = objectUrl;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(objectUrl);
    return;
  }

  let fileUri: string;
  try {
    const file = await File.downloadFileAsync(url, new File(Paths.cache, filename), {
      headers,
      idempotent: true,
    });
    fileUri = file.uri;
  } catch {
    throw new Error('Não foi possível baixar o certificado. Verifique sua conexão e tente novamente.');
  }

  if (!(await Sharing.isAvailableAsync())) {
    throw new Error('Este aparelho não permite compartilhar ou salvar arquivos pelo app.');
  }
  await Sharing.shareAsync(fileUri, {
    dialogTitle: 'Salvar certificado',
    mimeType: 'application/pdf',
    UTI: 'com.adobe.pdf',
  });
}

async function pdfError(response: Response) {
  const body = parseApiErrorBody(await response.text());
  return new Error(
    body?.code === 'certificate_not_found'
      ? 'Certificado não encontrado.'
      : 'Não foi possível baixar o certificado. Tente novamente.',
  );
}
