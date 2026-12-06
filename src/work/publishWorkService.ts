import { supabase } from '../lib/supabase';
import { priceInCents } from './validation';
import type { PublicationService } from './PublicationServiceFields';

export async function publishWorkService(
  businessId: string, workId: string, serviceId: string, service: PublicationService,
  workType: 'photo' | 'post', caption = '',
) {
  if (!supabase) throw { code: 'SETUP_REQUIRED' };
  const { error } = await supabase.rpc('publish_work_service', {
    target_business: businessId, target_work: workId, target_service: serviceId,
    service_name: service.name.trim(), service_pricing: service.pricingType,
    service_price: service.pricingType === 'fixed' ? priceInCents(service.price) : null,
    work_type: workType, photo_caption: caption.trim(),
  });
  if (error) throw error;
}

export async function publishPortfolioToFeed(businessId: string, photoId: string, title: string) {
  if (!supabase) throw { code: 'SETUP_REQUIRED' };
  const { error } = await supabase.rpc('publish_portfolio_to_feed', {
    target_business: businessId, target_photo: photoId, post_title: title,
  });
  if (error) throw error;
}
