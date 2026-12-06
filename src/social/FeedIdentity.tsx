import {UserRound} from 'lucide-react';
import {useAuth} from '../auth/AuthProvider';
import {PublicImage} from '../marketplace/PublicImage';
import {WorkContactLinks,useWorkContactAccess} from '../posts/WorkContactLinks';
import {usePublicWorkProfiles} from '../posts/usePublicWorkProfiles';
import {PostLink} from '../posts/PostLink';
import type{PublicProvider}from'../marketplace/types';
import type{SocialPost}from'./model';

const postProfileSlug = (post: SocialPost) => /^\/prestadores\/([^/?#]+)$/.exec(post.profileUrl ?? '')?.[1];

export function useFeedProfiles(posts: SocialPost[]) {
 const { session } = useAuth();
 const profiles = usePublicWorkProfiles(posts.flatMap(post => {
   const slug = post.kind === 'professional' ? postProfileSlug(post) : undefined;
   return slug ? [slug] : [];
 }));
 const canContact = useWorkContactAccess();
 return {
   profileFor: (post: SocialPost) => {
     const slug = postProfileSlug(post);
     const provider = slug ? profiles?.[slug] : undefined;
     return provider?.id === post.businessId ? provider : undefined;
   },
   canContact: (post: SocialPost) => post.kind === 'personal'
     ? !session || session.user.id !== post.authorId
     : Boolean(post.businessId && canContact(post.businessId)),
 };
}
export function FeedIdentity({post,provider}:{post:SocialPost;provider?:PublicProvider}){
 const identity=<><span className="post-provider-avatar">{provider?.avatarPath?<PublicImage businessId={provider.id} path={provider.avatarPath} alt="" avatar/>:<UserRound size={20} aria-hidden="true"/>}</span><span><strong>{post.author}</strong><small>{post.kind==='personal'?'Publicação pessoal':post.standaloneService?'Serviço':'Trabalho profissional'}</small></span></>;
 return <header className="feed-author">{post.profileUrl?<PostLink to={post.profileUrl} aria-label={post.author}>{identity}</PostLink>:<div>{identity}</div>}</header>;
}
export function ProfessionalFeedContact({post,provider}:{post:SocialPost;provider?:PublicProvider}){
 if(post.kind!=='professional'||post.status!=='published')return null;
 return <WorkContactLinks name={post.author} whatsapp={provider?.whatsapp} instagram={provider?.instagram} conversation={`/mensagens/projeto/${post.id}`} />;
}
