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

function reprate(id)
{ 	 	vid = document.getElementById("reven").value;
//alert(vid);
if(xmlHttp)
	{ 
				
		try
		{
			
					if(id=="Zone")
					{
						var url="reportrateby.php";
						url=url + "?id=" + id + "&vid=" + vid ;
						//alert(url);
						xmlHttp.open("GET",url,true);
						xmlHttp.send(null);
						xmlHttp.onreadystatechange=handleRequestStateChangezzz;

					}
					
					if(id=="Special")
					{
						var url="reportrateby.php";
						url=url + "?id=" + id + "&vid=" + vid ;
						//alert(url);
						xmlHttp.open("GET",url,true);
						xmlHttp.send(null);
						xmlHttp.onreadystatechange=handleRequestStateChangesss;

					}
					
					
		}
		catch(e)
		{
			alert("Error connecting to the server"+ e.toString());
		}
	}
}


function handleRequestStateChangezzz()
{	

	if(xmlHttp.readyState==4)
	{
		if(xmlHttp.status==200)
		{
			try
			{ 	
			 // alert(xmlHttp.responseText);
					    var result=xmlHttp.responseXML.documentElement;
						
						var i,x,xx;
						var opt;
						var a1;
						
						x=result.getElementsByTagName("entry");
						a1=document.getElementById('zone');
						a1.innerHTML="";	
						
						opt = document.createElement('option');
						opt.text = "-[select]-";
						opt.value = "0";
						a1.options.add(opt);
										
						for(i=0;i<x.length;i++)
						{
							opt = document.createElement('option');  
							xx=x[i].getElementsByTagName("id");
							opt.value =xx[0].firstChild.nodeValue ; 
							
							
							xx=x[i].getElementsByTagName("name");
							opt.text = xx[0].firstChild.nodeValue; 
							
							a1.options.add(opt);
						}

			  			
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

function handleRequestStateChangesss()
{	

	if(xmlHttp.readyState==4)
	{
		if(xmlHttp.status==200)
		{
			try
			{ 	
			  //alert(xmlHttp.responseText);
					    var result=xmlHttp.responseXML.documentElement;
						
						var i,x,xx;
						var opt;
						var a1;
						
						x=result.getElementsByTagName("entry");
						a1=document.getElementById('county');
						a1.innerHTML="";	
						
						opt = document.createElement('option');
						opt.text = "-[select]-";
						opt.value = "0";
						a1.options.add(opt);
										
						for(i=0;i<x.length;i++)
						{
							opt = document.createElement('option');  
							xx=x[i].getElementsByTagName("id");
							opt.value =xx[0].firstChild.nodeValue ; 
							
							
							xx=x[i].getElementsByTagName("name");
							opt.text = xx[0].firstChild.nodeValue; 
							
							a1.options.add(opt);
						}

			  			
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
