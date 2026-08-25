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

function selectfuel()
{//alert("hi");

vid = document.getElementById("vname").value;
//alert(vid);
if(xmlHttp)
	{ 
				
		try
		{
			
					if(vid!="")
					{
						var url="vendor_select.php";
						url=url + "?vid=" + vid;
					//alert(url);
						xmlHttp.open("GET",url,true);
						xmlHttp.send(null);
						xmlHttp.onreadystatechange=handleRequestStateChange39;

					}
					
					
		}
		catch(e)
		{
			alert("Error connecting to the server"+ e.toString());
		}
	}
}


function handleRequestStateChange39()
{	

	if(xmlHttp.readyState==4)
	{
		if(xmlHttp.status==200)
		{
			try
			{ 	
			             var result=xmlHttp.responseText;
						//alert(result);
						document.getElementById('fcharge').value=result;
						
				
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

