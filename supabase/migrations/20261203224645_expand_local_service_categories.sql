begin;
set local lock_timeout = '5s';

insert into public.categories (id, name) values
  ('comunicacao-visual', 'Comunicação Visual'),
  ('servicos-juridicos', 'Serviços Jurídicos'),
  ('pets', 'Pets'),
  ('fretes-mudancas', 'Fretes e Mudanças'),
  ('conserto-eletrodomesticos', 'Conserto de Eletrodomésticos'),
  ('comida-encomenda', 'Comida por Encomenda'),
  ('costura-ajustes', 'Costura e Ajustes')
on conflict (id) do nothing;

insert into public.offer_areas (id, name) values
  ('comunicacao-visual', 'Comunicação Visual'),
  ('servicos-juridicos', 'Serviços Jurídicos'),
  ('pets', 'Pets'),
  ('fretes-mudancas', 'Fretes e Mudanças'),
  ('conserto-eletrodomesticos', 'Conserto de Eletrodomésticos'),
  ('comida-encomenda', 'Comida por Encomenda'),
  ('costura-ajustes', 'Costura e Ajustes')
on conflict (id) do nothing;

with additions (area_id, id, name, terms) as (
  values
  ('comunicacao-visual', 'banners-impressao', 'Banners e impressão', 'banner lona impressão gráfica gráfica rápida'),
  ('comunicacao-visual', 'placas-fachadas', 'Placas e fachadas', 'placa fachada ACM letreiro luminoso'),
  ('comunicacao-visual', 'adesivos-envelopamento', 'Adesivos e envelopamento', 'adesivo envelopar plotagem adesivação'),
  ('servicos-juridicos', 'advogados', 'Advogados', 'advogado advogada'),
  ('servicos-juridicos', 'escritorios-advocacia', 'Escritórios de advocacia', 'escritório advocacia'),
  ('pets', 'banho-tosa', 'Banho e tosa', 'banho tosa pet shop cachorro'),
  ('pets', 'pet-sitter', 'Pet sitter', 'cuidador pets animais'),
  ('pets', 'passeadores', 'Passeadores', 'passeio cachorro passeador'),
  ('pets', 'adestramento', 'Adestramento', 'adestrador treino cachorro'),
  ('fretes-mudancas', 'pequenos-fretes', 'Pequenos fretes', 'frete carreto transporte'),
  ('fretes-mudancas', 'mudancas', 'Mudanças', 'mudança mudança residencial'),
  ('fretes-mudancas', 'entrega-moveis-eletros', 'Entrega de móveis e eletrodomésticos', 'entrega geladeira sofá móveis'),
  ('conserto-eletrodomesticos', 'geladeira-freezer', 'Geladeira e freezer', 'geladeira freezer refrigerador conserto'),
  ('conserto-eletrodomesticos', 'maquina-lavar', 'Máquina de lavar', 'lavadora máquina lavar roupas'),
  ('conserto-eletrodomesticos', 'fogao-forno', 'Fogão e forno', 'fogão forno cooktop'),
  ('comida-encomenda', 'bolos-doces', 'Bolos e doces', 'bolo doce confeitaria aniversário'),
  ('comida-encomenda', 'salgados', 'Salgados', 'salgado coxinha festa'),
  ('comida-encomenda', 'marmitas', 'Marmitas', 'marmita almoço refeição'),
  ('comida-encomenda', 'buffet-churrasco', 'Buffet e churrasco', 'buffet churrasco churrasqueiro'),
  ('costura-ajustes', 'barra-ajuste-roupas', 'Barra e ajuste de roupas', 'barra ajustar calça costureira'),
  ('costura-ajustes', 'consertos-roupas', 'Consertos de roupas', 'costura zíper consertar roupa'),
  ('costura-ajustes', 'roupas-sob-medida', 'Roupas sob medida', 'costureira alfaiataria vestido sob medida'),
  ('beleza-estetica', 'barbearia', 'Barbearia', 'barbeiro barba corte masculino'),
  ('beleza-estetica', 'cabeleireiro', 'Cabeleireiro', 'cabeleireira corte cabelo salão'),
  ('beleza-estetica', 'manicure-pedicure', 'Manicure e pedicure', 'unhas manicure pedicure'),
  ('beleza-estetica', 'sobrancelhas-cilios', 'Sobrancelhas e cílios', 'sobrancelha cílios lash designer'),
  ('construcao', 'engenharia-civil-projetos', 'Engenharia civil e projetos', 'engenheiro engenharia civil projeto estrutural'),
  ('construcao', 'obras-reformas', 'Obras e reformas', 'obra construção reforma pedreiro'),
  ('construcao', 'estruturas-metalicas', 'Estruturas metálicas', 'estrutura metálica montagem aço'),
  ('eventos-decoracao', 'fotografia-video', 'Fotografia e vídeo', 'fotógrafo fotos filmagem vídeo'),
  ('eventos-decoracao', 'dj-som', 'DJ e som', 'dj som sonorização festa'),
  ('eventos-decoracao', 'aluguel-mesas-cadeiras', 'Aluguel de mesas e cadeiras', 'locação alugar mesa cadeira'),
  ('limpeza', 'diaristas', 'Diaristas', 'diarista faxina faxineira')
), inserted as (
  insert into public.offer_activities (id, name, terms, kind)
  select id, name, terms, 'service' from additions
  on conflict (id) do nothing
  returning id
)
insert into public.offer_activity_areas (activity_id, area_id)
select a.id, a.area_id from additions a
left join inserted i on i.id = a.id
where i.id is not null or exists (select 1 from public.offer_activities o where o.id = a.id)
on conflict (activity_id, area_id) do nothing;

commit;
