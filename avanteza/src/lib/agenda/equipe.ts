// Quem é da equipe (ativo, com acesso de trabalho; cliente e revisor não entram) e se tem o Google Agenda conectado.
import { rawQuery } from "@/lib/db/client";
import type { PessoaAgenda } from "./equipe-base";

export async function equipeDaAgenda(eu: string): Promise<PessoaAgenda[]> {
  const r = await rawQuery<{ id: string; email: string; nome: string; google: string | null; conectado: boolean }>(
    `select a.id, lower(a.email) as email, coalesce(nullif(trim(a.name), ''), split_part(a.email, '@', 1)) as nome,
            lower(g.google_email) as google, g.user_email is not null as conectado
       from avanteza.admins a left join avanteza.google_agenda g on g.user_email = lower(a.email)
      where a.active and a.role in ('admin','member','operador') order by 3`,
  );
  const primeiro = (n: string) => n.split(/\s+/)[0];
  return r.map((p) => ({
    id: p.id, email: p.email, convite: p.google ?? p.email, conectado: p.conectado, eu: p.email === eu.toLowerCase(),
    nome: r.filter((x) => primeiro(x.nome) === primeiro(p.nome)).length > 1 ? p.nome : primeiro(p.nome),
  }));
}
