<?php
session_start();
include("session_making.php");
 include("vendor_edit_action.php");	

  $uid=$_REQUEST['id'];
  
  if($_REQUEST['act']=='Active'){
   
	@extract($_POST);
	$delete=mysql_query("update t_country set f_coun_status='Active' where f_counid =$_REQUEST[idd]");
	if($delete)
	{
	    $updatepri = mysql_query("update t_country_price set f_con_status='Active' where f_con_id=$_REQUEST[idd]");
	}
	@header("location:admin_vendor_details_edit.php?id=$_REQUEST[id1]");
	}
	
	if($_REQUEST['act']=='InActive'){
	@extract($_POST);	
	$delete=mysql_query("update t_country set f_coun_status='InActive' where f_counid =$_REQUEST[idd]");
	if($delete)
	{
	    $updatepri = mysql_query("update t_country_price set f_con_status='InActive' where f_con_id=$_REQUEST[idd]");
	
	}
	@header("location:admin_vendor_details_edit.php?id=$_REQUEST[id1]");
	}
 
 //$qu="select ve.*,zo.* from t_vendor_details AS ve LEFT JOIN t_zone_details AS zo ON zo.f_venid = ve.f_vendor  where f_vendor_id='$uid'";
 $qu="select * from t_vendor_details  where f_vendor_id='$uid'";
 $sq=mysql_query($qu);
 $ro=mysql_fetch_array($sq); 
  $veid=$ro['f_vendor_id']; 
  $vnam=$ro['f_vendor'];
 $ful=$ro['f_fuel'];
 
?>
<link href="stylesheet.css" rel="stylesheet" type="text/css" />
<link href="stylesheet1.css" rel="stylesheet" type="text/css" />
<link href="styles.css" rel="stylesheet" type="text/css" />
<script language="javascript" src="ven_weit.js"></script>

<script type="text/javascript" language="javascript">

 var rowcountt=2;

function weitaddfn()
{		
	
	var newRow=document.getElementById("wet").insertRow(rowcountt);
	var oCell=newRow.insertCell(0);
	oCell.setAttribute("align","center");
	var textNode=document.createTextNode(rowcountt);
	oCell.appendChild(textNode);
	oCell=newRow.insertCell(1);
	oCell.innerHTML="<input type='text' size='15' name='weit_"+rowcountt+"'>";
	oCell=newRow.insertCell(2);
	oCell.innerHTML="<input type='text' size='15' name='rate_"+rowcountt+"'>";
	document.form1.addrow.value=rowcountt;
	rowcountt++;
	
}
</script>

 <script language="javascript">
function check2()
{
valid=document.form1;

var str2=valid.dest.value;
	
    if(valid.dest.value=="") 
	{ 
		alert("please enter destination");
	   valid.dest.focus(); 
	   return false;	
	}
    
 
 
}
 </script>
  
 <script language="javascript">
 function check4()
{
valid2=document.form2;
var str4=valid2.wgt.value;
	str4=str4.toString();
    if(valid2.wgt.value=="") 
	{ 
	 alert("Please enter weight");
	valid2.wgt.focus();
	 return false;	
	}
    else if(isNaN(str4))
	{ 
	alert("weight must be in number");
	 valid2.wgt.focus(); 
	 return false;	
	}
	}
	</script>
	
    
 <script language="javascript">
function check6()
{
valid3=document.form3;
  var str6=valid3.amoun.value;
	str6=str6.toString();
    if(valid3.amoun.value=="") 
	{ 
	 alert("Please enter amount");
	valid3.amoun.focus();
	 return false;	
	}
    else if(isNaN(str6))
	{ 
	alert("amount must be in number");
	 valid3.amoun.focus(); 
	 return false;	
	}
	}
function MM_openBrWindow(theURL,winName,features) { //v2.0
  window.open(theURL,winName,features);
}
</script>
<script type="text/javascript">
function vendorfin()
{
//alert("error");

zoneag = document.getElementById("fuelsel").value;
//alert(zoneag);
document.getElementById("fhid").value = zoneag;

venag = document.getElementById("rateby").value;
//alert(venag);
document.getElementById("rhid").value = venag;

}

function vendorfinal()
{
//alert("error");

zoneag = document.getElementById("fhid").value;

document.getElementById("fuelsel").value = zoneag;

venag = document.getElementById("rhid").value;

document.getElementById("rateby").value = venag;

}

</script>
<script language="javascript">
function updetail(form)
{ 
  form.method="post";
  form.action="updateail.php";
  form.submit();
  
}

function changefuel(id)
{
fuel=document.getElementById("fuelsel").value;
 if(fuel=="")
 {
  alert("Please enter fuel charge!");
  return false;
 }
 if(window.XMLHttpRequest)
 {
  xmlhttp=new XMLHttpRequest();
 }
 else
 {
  xmlhttp=new ActiveXObject("Microsoft.XMLHTTP");
 }
 xmlhttp.onreadystatechange=function()
 {
  if(xmlhttp.readyState==4 && xmlhttp.status==200)
  {
   res=xmlhttp.responseText;
   window.location="admin_vendor_details_edit.php?id="+id+"&fmsg=1";
   document.getElemenetById("fuelupdate").innerHTML='';
  }
 }
 xmlhttp.open("GET","change_fuel.php?id="+id+"&fuel="+fuel,true);
 xmlhttp.send();
 return false;
}

function openwin(vid)
{
var venid=vid;
var rby=document.getElementById("rateby").value;

MM_openBrWindow('admin_country_edit.php?id='+venid+ '& id2='+rby,'test1','location=yes,status=yes,width=700,height=600,scrollbars=yes');
}
</script>
<body onLoad="vendorfinal();">
<table width="900" border="0" align="center" cellpadding="0" cellspacing="0">
  <tr>
    <td align="center" valign="top"></td>
  </tr>
  <tr>
    <td align="left" valign="top" height="10"></td>
  </tr>
  <tr>
    <td align="left" valign="top"><table width="100%" border="0" cellspacing="0" cellpadding="0">
      <tr>
        <td width="27" align="left" valign="top" class="tbtoplft"></td>
        <td width="846" align="center" valign="middle" class="tbtopbg"><span class="tttxt">Vendor  Entry </span></td>
        <td width="27" align="left" valign="top" class="tbtoprit">&nbsp;</td>
      </tr>
      <tr>
        <td align="left" valign="top" class="tblftbg">&nbsp;</td>
        <td align="center" valign="top" bgcolor="#F2FAFD">
        <br />
        <table width="65%" height="75" border="0" cellpadding="0" cellspacing="0">
<tr>
                           <td align="center" valign="middle">
                           <form id="form1" name="form1" method="post" action="" onSubmit="return check2();">
                             <table width="66%" height="317" border="0" cellpadding="0" cellspacing="0">
                               <tr>
                                 <td height="30" align="left" valign="middle" class="formtxt">Vendor Name</td>
 <td height="30" align="left" valign="middle"><label>
                                   <input name="selcus" type="text" id="selcus" size="15" readonly value="<?php echo $vnam ; ?>">
                                   <input name="vendhid" type="hidden" id="vendhid" size="5" value="<?php echo $veid;?>">
 </label></td>
                               </tr>
                               <tr>
                                 <td height="30" align="left" valign="middle"><span class="formtxt">Fuel Charge </span></td>
                                 <td height="30" align="left" valign="middle"><input name="fuelsel" type="text" id="fuelsel" size="15" value="<?php echo $ful; ?>"><input name="fhid" type="hidden" id="fhid" size="7" value="<?php echo $ful;?>">&nbsp;<a href="#" style="color:#0066CC" onclick="return changefuel(<?php echo $veid;?>);">Change</a></td>
                               </tr>
                               <tr>
                                 <td width="49%" height="30" align="left" valign="middle"><label></label>                                 
                                   <span class="formtxt">Rate By</span></td>
                                 <td width="51%" height="30" align="left" valign="middle"><label>
                                 <select name="rateby" id="rateby" onChange="vendorfin();">
                                   <option value="Zone">Zone</option>
                                   <option value="Special">Special</option>
							     </select>
                                 <input name="rhid" type="hidden" id="rhid" size="7" value="<?php echo $_POST['rateby'];?>">
                                 </label></td>
                               </tr>
                               <tr>
                                 <td height="5" colspan="2" align="center" valign="middle" id="fuelupdate" style="color:#0099CC">&nbsp;<?php if($_REQUEST['fmsg']=='1') { echo 'fuel updated!'; } ?></td>
                               </tr>
                               <tr>
                                 <td height="30" align="center" valign="middle"><label>
                                   <input type="submit" name="vendorshow" id="vendorshow" value="show">
                                   </label></td>
                                  <td height="30" align="center" valign="middle"><label>
                                  <input name="conedit" type="submit" id="conedit"  value="Country Edit"  onClick="openwin(<?php echo $uid;?>);">
                                   <?php /*?><input type="submit" name="conedit" id="conedit" value="Country Edit" onClick="MM_openBrWindow('admin_coun_price_edit.php?id=<?php echo $_POST['vendhid']; ?> && id2=<?php echo $coid;?>','CountryRate','width=700,height=600')" ><?php */?>
                                 </label></td>
                               </tr>
                               <tr>
                                 <td height="67" colspan="2" align="center" valign="middle">
                                 <?php 
								 if(isset($_REQUEST['vendorshow']))
								    { 
								        $rby=$_REQUEST['rateby'];
								 
								      if($rby=="Zone")
									   {
									    
									      $raqry="select * from  t_rate_details where f_venid='$uid' AND f_rateby='$rby'";
										  
                                         $raq=mysql_query($raqry);
                                         $rarw=mysql_fetch_array($raq);
										 $raid=$rarw['f_rateid'];
										
										 
										 $zoqry="select * from  t_zone_details where f_rateid='$raid'";
                                         $zoq=mysql_query($zoqry);
										 $zonum=mysql_num_rows($zoq);
										 if($zonum>0)
										 {
								 ?>
                                 <table width="395" border="0" cellpadding="0" cellspacing="0" bordercolor="#0000FF" id="wet">
                                   <tr>
                                     <td width="62" height="30" class="tttxp">Sl no </td>
                                     <td width="123" class="tttxp">Zone</td>
                                     <td colspan="2" class="tttxp">price</td>
                                     <td colspan="3" class="tttxp">country</td>
                                   </tr>
                                   <tr>
                                     <?php 
                                        $i=1;
                                        while($zorw=mysql_fetch_array($zoq))
										{ //echo "hi";
										     $zoname=$zorw['f_zone'];
											 $zoid=$zorw['f_zoid'];
                                        
                                        ?>
                                     <td height="35" align="center" valign="middle" class="tttxpp"><?php echo $i;?></td>
                                     <td height="35" align="center" valign="middle" class="tttxpp"><?php echo $zoname;?></td>
                                    <!-- onClick="window.open('admin_volume_details_edit.php?id=<?php// echo $v1; ?>','myExample4','width=550,height=550 ,scrollbars=1,status=1,resizable=1');"-->
                                  <td width="47" height="35" align="center" valign="middle"><a href="#"><img src="images/new_ico/add.jpg" width="15" height="15" border="0" onClick="MM_openBrWindow('admin_destination_details.php?id=<?php echo $veid;?> && id2=<?php echo $zoname;?>','Rateentry','width=700,height=400')" title="add"></a></td>
                                     <td width="47" height="35" align="center" valign="middle"><a href="#"><img src="images/new_ico/edit.jpg" width="15" height="15" border="0" onClick="MM_openBrWindow('admin_destination_details_edit.php?id=<?php echo $veid;?> && id2=<?php echo $zoname;?>','RateModify','width=700,height=600')"></a></td>
                                     <td width="18" height="35" align="center" valign="middle">&nbsp;</td>
                                     <td width="46" height="35" align="center" valign="middle"><a href="#"><img src="images/new_ico/add.jpg" alt="" width="15" height="15" border="0" onClick="MM_openBrWindow('admin_country_details.php?id=<?php echo $zoname;?> && id2=<?php echo $veid;?>','ZoneCountryEdit','width=700,height=400')" title="add"></a></td>
                                     <td width="51" height="35" align="center" valign="middle"><a href="#"><img src="images/new_ico/edit.jpg" width="15" height="15" border="0" onClick="MM_openBrWindow('admin_coun_edit.php?id=<?php echo $zoname;?> && id2=<?php echo $veid;?>','CounModify','width=700,height=600')"></a></td>
                                     <td width="1" height="30" align="center" valign="middle"></td>
                                   </tr>
                                   <?php 
									     $i++;
									 }
									 ?>
                                 </table>         
                                 <?php
								       }
									  }
								 ?>                                 </td>
                               </tr>
                               
                               <tr>
                                 <td height="10" align="left" valign="middle">&nbsp;</td>  
								 <td height="10" align="right" valign="middle">&nbsp;</td>
                               </tr>
                               <tr>
                                 <td height="30" colspan="2" align="center" valign="middle">
                                 <?php 
								 if($rby=="Special")
								     {
									    $coqry="select * from  t_country where f_rateid in(select f_rateid from  t_rate_details where f_venid='$uid' AND f_rateby='$rby')";
										// $_SESSION['$raqry'] = $raqry;
                                         //$raq=mysql_query($raqry);
                                         //$rarw=mysql_fetch_array($raq);
										// $raid=$rarw['f_rateid'];
										
										 
										 //$coqry="select * from  t_country where f_rateid='$raid'";
                                         $coq=mysql_query($coqry);
										 $conum=mysql_num_rows($coq);
										 if($conum>0)
										 {
								 ?>
                                 <table width="98%" border="0" cellspacing="0" cellpadding="0">
                                   <tr>
                                     <td width="33%" height="30" align="center" valign="middle" class="tttxp">Sl.No</td>
                                     <td width="35%" height="30" align="left" valign="middle" class="tttxp">Country</td>
                                     <td height="30" colspan="2" align="center" valign="middle" class="tttxp">Price</td>
                                       <td height="30" colspan="2" align="center" valign="middle" class="tttxp">Action</td>
                                   </tr>
                                   <tr>
                                   <?php
                                        $j=1;
                                        while($corw=mysql_fetch_array($coq))
										{ //echo "hi";
										     $coname=$corw['f_country'];
											 $coid=$corw['f_counid'];
											 $constatus = $corw['f_coun_status'];
                                        
                                        ?>
                                     <td height="35" align="center" valign="middle"><?php echo $j;?></td>
                                     <td height="35" align="left" valign="middle"><?php echo $coname;?>
                                     <label>                                     </label></td>
                                     <td width="16%" height="35" align="center" valign="middle"><?php if($constatus=='Active'){?><a href="#"><img src="images/new_ico/add.jpg" width="15" height="15" border="0" onClick="MM_openBrWindow('admin_country_price.php?id=<?php echo $_POST['vendhid']; ?> && id2=<?php echo $coid;?>','Rateentry','width=700,height=400')" title="add"></a><?php } else {?><img src="images/new_ico/add.jpg" width="15" height="15" border="0" title="add"><?php } ?></td>
                                     <td width="16%" height="35" align="center" valign="middle"><?php if($constatus=='Active'){?><a href="#"><img src="images/new_ico/edit.jpg" width="15" height="15" border="0" onClick="MM_openBrWindow('admin_coun_price_edit.php?id=<?php echo $_POST['vendhid']; ?> && id2=<?php echo $coid;?>','CountryRate','width=700,height=600')" ></a><?php } else{?><img src="images/new_ico/edit.jpg" width="15" height="15" border="0" title="edit"><?php } ?></td>
                                     <td height="30" valign="middle"><?php 
															if($corw['f_coun_status'] == "Active"){
															
															 ?>
                    <a href="admin_vendor_details_edit.php?idd=<?php echo $corw['f_counid'];?> & id1=<?php echo $uid; ?> &amp;act=InActive&pid=<?php echo $_REQUEST['f_counid'];?>"><img src="images/new_ico/right.jpg" width="25" height="25"  border="0" title="Deactive" onClick="return confirm('Do you really want to Deactivate?');" /></a>
                    <?php } else{ 
					         
					?>
                    <a href="admin_vendor_details_edit.php?idd=<?php echo $corw['f_counid'];?> & id1=<?php echo $uid; ?> &amp;act=Active&pid=<?php $_REQUEST['f_counid'];?>"><img src="images/new_ico/fals.jpg" width="25" height="25"  border="0" title="Active" onClick="return confirm('Do you really want to Activate?');" /></a>
                    <?php } ?></td>
                    
                                   </tr>
                                    <?php 
									     $j++;
									 }
									 ?>
                                    
                                 </table>
                                 <?php 
								     }
									 } ?>
                                    <!--<a href="updateail.php"> <input type="button" name="but" value="update"></a>-->
                                     <?php
								 }
								 ?>   
                                                               </td>
                               </tr>
                               <tr>
                                 <td height="30" colspan="2" align="center" valign="middle"><?php echo $res;?></td>
                               </tr>
                               <tr>
                                 <td height="30" colspan="2" align="center" valign="middle"><label></label></td>
                               </tr>
                             </table>
                             <br/>
                             <p>&nbsp;</p>
                           </form>                           						   </td>
              </tr>
            </table>
          </td>
        <td align="left" valign="top" class="tbritbg">&nbsp;</td>
      </tr>
      <tr>
        <td align="left" valign="top" class="tbdowlft">&nbsp;</td>
        <td align="center" valign="middle" class="tbdowbg"><?php echo $result1;?></td>
        <td align="left" valign="top" class="tbdowrit">&nbsp;</td>
      </tr>
    </table></td>
  </tr>
  <tr>
    <td align="center" valign="top" height="10"></td>
  </tr>
  <tr>
    <td align="center" valign="top"><?php include("admin_footer.php");?></td>
  </tr>
</table>
</body>
</html>
