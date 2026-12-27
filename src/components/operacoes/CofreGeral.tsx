"use client";
// Operações → Acessos: todos os logins num lugar só — ferramentas da equipe e as contas de cada empresa — com busca e
// "Importar lista". Cada grupo reaproveita os cartões do cofre (copiar login, mostrar/copiar senha, editar, remover).
import { useState } from "react";
import { useRouter } from "next/navigation";
import type { Acesso } from "@/lib/operacoes/acessos-base";
import { Acessos, bateBusca } from "./Acessos";
import { ImportarAcessos } from "./ImportarAcessos";

export interface GrupoCofre { id: string | null; nome: string; itens: Acesso[] }

const sem = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export function CofreGeral({ grupos, podeEditar }: { grupos: GrupoCofre[]; podeEditar: boolean }) {
  const router = useRouter();
  const [busca, setBusca] = useState("");
  const [aviso, setAviso] = useState<string | null>(null);
  const empresas = grupos.filter((g) => g.id).map((g) => ({ id: g.id!, nome: g.nome }));
  const total = grupos.reduce((n, g) => n + g.itens.length, 0);

  const visiveis = grupos
    .map((g) => {
      const peloNome = busca.trim() !== "" && sem(g.nome).includes(sem(busca.trim()));
      return { g, filtro: peloNome ? "" : busca, n: peloNome ? g.itens.length : g.itens.filter((a) => bateBusca(a, busca)).length, peloNome };
    })
    .filter((x) => !busca.trim() || x.peloNome || x.n > 0);

  return (
    <>
      <div className="op-barra ac-barra">
        <input type="search" className="ac-busca" placeholder="Buscar empresa, conta ou login" value={busca} onChange={(e) => setBusca(e.target.value)} aria-label="Buscar acesso" />
        {podeEditar && <ImportarAcessos empresas={empresas} onFim={(m) => { setAviso(m); router.refresh(); }} />}
        <span className="small muted">{total} {total === 1 ? "acesso" : "acessos"}</span>
        {aviso && <span className="small" role="status">{aviso}</span>}
      </div>
      {visiveis.length === 0 && <div className="empty" style={{ marginTop: 12 }}>Nada encontrado para “{busca}”.</div>}
      {visiveis.map(({ g, filtro, n }) => (
        <section key={g.id ?? "equipe"} className="ac-grupo" aria-labelledby={`ac-g-${g.id ?? "equipe"}`}>
          <h2 id={`ac-g-${g.id ?? "equipe"}`}>{g.nome} <span className="pill pill-sand">{n}</span></h2>
          <Acessos
            key={g.itens.map((a) => a.id + a.atualizado_em).join("|")}
            inicial={g.itens}
            clientId={g.id}
            podeEditar={podeEditar}
            busca={filtro}
            discreto
            categoriaPadrao={g.id ? "mercadolivre" : "drive"}
            textoVazio={g.id ? "Nenhum acesso desta empresa ainda." : "Nenhuma ferramenta da equipe ainda."}
          />
        </section>
      ))}
    </>
  );
}
