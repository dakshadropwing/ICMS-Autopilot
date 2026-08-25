// JavaScript Document

var xmlHttp=createXmlHttpRequestObject();

function createXmlHttpRequestObject()
{
	
	var xmlHttp;
	try//try-1
	{
		
		xmlHttp=new XMLHttpRequest();
	
	}//try-1
	catch(e)//catch-1
	{
		var xmlHttpVersions=new Array("MSXML2.XMLHTTP.6.0",
									  "MSXML2.XMLHTTP.5.0",
									  "MSXML2.XMLHTTP.4.0",
									  "MSXML2.XMLHTTP.3.0",
									  "MSXML2.XMLHTTP",
									  "Microsoft.XMLHTTP");
		for(var i=0;i<xmlHttpVersions.length && !xmlHttp; i++)//for-1
		 {
			  try//try-2
			  {
				var xmlHttp=new ActiveXObject(xmlHttpVersions[i]);
				
			  }//try-2
			  catch(e){}//catch-2
			
		 }//for-1
	}//catch-1
	
	if(!xmlHttp)
	 alert("Error creating xmlHttp Object" +e.toString());

	 return xmlHttp;

}

function findcredit(id)
{ 	 	//alert(id);
if(xmlHttp)
	{ 
				
		try
		{
			
					if(id!="")
					{
						var url="credit_pay.php";
						url=url + "?id=" + id;
					//	alert(url);
						xmlHttp.open("GET",url,true);
						xmlHttp.send(null);
						xmlHttp.onreadystatechange=handleRequestStateChange;

					}
					
					
		}
		catch(e)
		{
			alert("Error connecting to the server"+ e.toString());
		}
	}
}


function handleRequestStateChange()
{	

	if(xmlHttp.readyState==4)
	{
		if(xmlHttp.status==200)
		{
			try
			{ 	
			             var result=xmlHttp.responseText;
						 var name = new Array();
						var name = result.split("-");
						//alert(name[0]);	
						
						//alert(name[1]);
						document.getElementById('crcomname').value=name[0] ;
						document.getElementById('crtotalam').value=name[1] ;
				        document.getElementById('crextam').value=name[2] ;
						document.getElementById('crbalance').value=name[3] ;
						
			}
			catch(e)
			{
				 alert("Error retrieving response" + e.toString());
			}
		}
		else
		{
			alert("Problem retriveing the data" + xmlHttp.statusText());
		}
	
	}
}

