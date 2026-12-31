export async function seedOwner(mf,login){
 const directory=await mf.getDurableObjectNamespace('DIRECTORY');
 const stub=directory.get(directory.idFromName('workspace-accounts-v1'));
 const response=await stub.fetch('https://fixture/seed',{method:'POST',body:JSON.stringify({login})});
 if(!response.ok)throw Error('Isolated owner fixture failed');
 return response;
}
export async function browserAccounts(mf,...logins){
 const owners={};
 for(const login of logins)owners[login]=(await (await seedOwner(mf,login)).json()).key;
 return {...process.env,NEXT_LOCAL_FIXTURES:JSON.stringify(owners)};
}
