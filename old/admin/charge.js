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

function calculate()
{ 	 
//alert("welcome");
vid = document.getElementById("vendor").value;
did= document.getElementById("dest").value;
cid = document.getElementById("comname").value;
wid= document.getElementById("charweit").value;
sid=document.getElementById("stuff").value;
rid=document.getElementById("shrateby").value;
zid=document.getElementById("shzone").value;
//alert(vid);
//alert(did);
//alert(cid);
if(xmlHttp)
	{ 
				
		try
		{
			
					if(vid!="" && did!="" && cid!="" && wid!="" && sid!="")
					{
						var url="charge.php";
						url=url + "?vid=" + vid + "&did=" + did + "&cid=" + cid + "&wid=" + wid + "&sid=" + sid + "&rid=" + rid + "&zid=" + zid;
						//alert(url);
						xmlHttp.open("GET",url,true);
						xmlHttp.send(null);
						xmlHttp.onreadystatechange=handleRequestStateChange9;

					}
					
					
		}
		catch(e)
		{
			alert("Error connecting to the server"+ e.toString());
		}
	}
}


function handleRequestStateChange9()
{	

	if(xmlHttp.readyState==4)
	{
		if(xmlHttp.status==200)
		{
			try
			{ 	
			             var result=xmlHttp.responseText;
				//alert(result);
						document.getElementById('charge').value=result ;
						
				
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

