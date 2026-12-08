import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "../lib/database.types";
import type { Offer, OfferCatalog, OffersRepository } from "./model";
import { priceInCents } from "../work/validation";
export function createOffersRepository(
  client: SupabaseClient<Database>,
): OffersRepository {
  let discoveryRetryAt = 0;
  async function command(
    business: string,
    id: string,
    command: string,
    data: Json = {},
  ) {
    const r = await client.rpc("offer_command", {
      target_business: business,
      target_offer: id,
      command,
      data,
    });
    if (r.error) throw r.error;
    return r.data;
  }
  return {
    async postOffer(kind, post) {
      const r = await client.rpc("get_post_offer", {
        post_kind: kind,
        target_post: post,
      });
      if (r.error) throw r.error;
      return r.data as unknown as Offer | null;
    },
    async linkPost(kind, post, offer) {
      const r = await client.rpc("set_post_offer", {
        post_kind: kind,
        target_post: post,
        ...(offer
          ? { target_offer: offer.id, offer_source: offer.source }
          : {}),
      });
      if (r.error) throw r.error;
    },
    async catalog() {
      const r = await client.rpc("offers_catalog");
      if (r.error) throw r.error;
      return r.data as unknown as OfferCatalog;
    },
    async list(business, privateView) {
      const r = await client.rpc("offers_query", {
        target_business: business,
        include_private: privateView,
      });
      if (r.error) throw r.error;
      return r.data as unknown as Offer[];
    },
    async listManaged(business, kind) {
      // A RPC de exibição combina as duas origens e limita a resposta a 200.
      // Aqui a leitura dos itens atuais usa a RLS existente e o limite de 100 por negócio.
      type ManagedRow = Omit<Offer, 'source' | 'image_path' | 'author' | 'slug'> & {
        photo: { storage_path: string; media_state: string } | null;
        business: { name: string; slug: string } | null;
      };
      const { data, error } = await client.from('business_offers')
        .select('id,business_id,kind,name,description,area_id,activity_ids,pricing_type,price_amount_cents,active,featured,image_id,created_at,updated_at,photo:offer_images!offer_image_fk(storage_path,media_state),business:businesses!business_offers_business_id_fkey(name,slug)')
        .eq('business_id', business).eq('kind', kind).is('deleted_at', null)
        .order('created_at').order('id').limit(100)
        .overrideTypes<ManagedRow[], { merge: false }>();
      if (error) throw error;
      return (data ?? []).map(({ photo, business, ...row }) => ({
        ...row, source: 'offer', author: business?.name ?? '', slug: business?.slug ?? '',
        image_path: photo?.media_state === 'ready' ? photo.storage_path : null,
      }));
    },
    async get(id, source) {
      const r = await client.rpc("offers_query", { target_offer: id });
      if (r.error) throw r.error;
      return (
        (r.data as unknown as Offer[]).find((o) => o.source === source) ?? null
      );
    },
    async search(f, signal) {
      const args = {
        p_query: f.query,
        p_city: f.city,
        p_area: f.area,
        p_kind: f.kind,
        p_page: f.page,
        p_provider_type: f.providerType,
      };
      if (Date.now() >= discoveryRetryAt || f.region) {
        const discovery = client.rpc("search_discovery", { ...args, p_region: f.region ?? "" }, { get: true });
        const result = await (signal ? discovery.abortSignal(signal) : discovery);
        if (!result.error) {
          discoveryRetryAt = 0;
          return result.data as unknown as Awaited<ReturnType<OffersRepository["search"]>>;
        }
        if (result.error.code !== "PGRST202") throw result.error;
        discoveryRetryAt = Date.now() + 60_000;
        if (f.region) throw result.error;
      }
      const query = client.rpc("search_unified", args, { get: true });
      const r = await (signal ? query.abortSignal(signal) : query);
      if (r.error) throw r.error;
      return r.data as unknown as Awaited<
        ReturnType<OffersRepository["search"]>
      >;
    },
    async save(business, id, input) {
      return (await command(business, id, "save", {
        kind: input.kind,
        name: input.name.trim(),
        description: input.description.trim(),
        areaId: input.areaId,
        activityIds: input.activityIds,
        pricingType: input.pricingType,
        priceCents:
          input.pricingType === "quote" ? null : priceInCents(input.price),
        active: input.active,
        featured: input.kind === "product" && input.featured,
        expectedUpdatedAt: input.expectedUpdatedAt ?? null,
      })) as unknown as Offer;
    },
    async remove(business, id) {
      await command(business, id, "delete");
    },
    async image(path, expiresIn = 60) {
      const r = await client.storage
        .from("business-offers")
        .createSignedUrl(path, expiresIn);
      if (r.error) throw r.error;
      return r.data.signedUrl;
    },
    async upload(business, id, imageId, blob) {
      if (blob.type !== "image/webp" || blob.size < 1 || blob.size > 5242880)
        throw new Error("Imagem inválida.");
      const im = (await command(business, id, "prepare_image", {
        imageId,
      })) as { storage_path?: string };
      const path = `${business}/${id}/${imageId}.webp`;
      if (im.storage_path !== path)
        throw new Error("Resposta de imagem inválida.");
      const finalize = () =>
        command(business, id, "finalize_image", { imageId });
      try {
        await finalize();
        return;
      } catch (e) {
        if (!(e && typeof e === "object" && "code" in e && e.code === "22023"))
          throw e;
      }
      const r = await client.storage
        .from("business-offers")
        .upload(path, blob, {
          contentType: "image/webp",
          upsert: false,
          cacheControl: "60",
        });
      if (r.error) {
        try {
          await finalize();
          return;
        } catch {
          throw r.error;
        }
      }
      await finalize();
    },
  };
}
