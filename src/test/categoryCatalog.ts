// Fixtures exclusivamente locais; nunca semeiam o Supabase.
import { categories } from '../config/categories';
export const categoryCatalog16 = [
  ...categories.map(({id,name})=>({id,name})),
  {id:'seguranca-eletronica',name:'Segurança eletrônica'},
  {id:'energia-solar',name:'Energia solar'},
  {id:'hidraulica',name:'Hidráulica'},
  {id:'eventos-decoracao',name:'Eventos e decoração'},
  {id:'materiais-ferramentas',name:'Materiais e ferramentas'},
  {id:'tecnologia',name:'Tecnologia'},
  {id:'serralheria-metalurgica',name:'Serralheria e Metalúrgica'},
  {id:'mecanica-automotivo',name:'Mecânica e Automotivo'},
  {id:'jardinagem-paisagismo',name:'Jardinagem e Paisagismo'},
  {id:'beleza-estetica',name:'Beleza e Estética'},
];

export const categoryCatalog23 = [
  ...categoryCatalog16,
  {id:'comunicacao-visual',name:'Comunicação Visual'},
  {id:'servicos-juridicos',name:'Serviços Jurídicos'},
  {id:'pets',name:'Pets'},
  {id:'fretes-mudancas',name:'Fretes e Mudanças'},
  {id:'conserto-eletrodomesticos',name:'Conserto de Eletrodomésticos'},
  {id:'comida-encomenda',name:'Comida por Encomenda'},
  {id:'costura-ajustes',name:'Costura e Ajustes'},
];
