<?php
include("session_making.php");
 include("vendor_edit_action.php");	
 
 
		$qr="select * from t_cust_details where f_cust_id='".$_GET['pid']."'";
		$sq=mysql_query($qr);
		$ro=mysql_fetch_array($sq);									
		$idd=$ro['f_cust_id'];
		$name=$ro['f_comp_name'];
		

	  $uid=$_REQUEST['id']; 
	  
	  $quss="select * from t_vendor_details  where f_vendor_id='$uid'";
	  $sqss=mysql_query($quss);
	  $ross=mysql_fetch_array($sqss); 
	  $veid=$ross['f_vendor_id']; 
	  $vnam=$ross['f_vendor'];
	  $ful=$ross['f_fuel'];
 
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
function agree()
{
//alert("error");

zoneag = document.getElementById("rateag").value;
//alert(zoneag);
document.getElementById("rehid").value = zoneag;

venag = document.getElementById("agvendor").value;
//alert(venag);
document.getElementById("vehid").value = venag;

}

function agreement()
{
//alert("error");

zoneag = document.getElementById("rehid").value;

document.getElementById("rateag").value = zoneag;

venag = document.getElementById("vehid").value;

document.getElementById("agvendor").value = venag;

}

</script>
<body onLoad="agreement();">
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
        <td width="846" align="center" valign="middle" class="tbtopbg"><span class="tttxt">Agreement Entry</span></td>
        <td width="27" align="left" valign="top" class="tbtoprit">&nbsp;</td>
      </tr>
      <tr>
        <td align="left" valign="top" class="tblftbg">&nbsp;</td>
        <td align="center" valign="top" bgcolor="#F2FAFD">
        <br />
        <table width="65%" height="75" border="0" cellpadding="0" cellspacing="0">
<tr>
                           <td align="center" valign="middle"><form id="form1" name="form1" method="post" action="" onSubmit="return check2();">
                             <table width="66%" height="292" border="0" cellpadding="0" cellspacing="0">
                               <tr>
                                 <td height="30" align="left" valign="middle" class="formtxt">&nbsp;</td>
                                 <td align="left" valign="middle" class="formtxt">Company Name</td>
                                 <td height="30" align="left" valign="middle"><label>
                                   <input name="comname" type="text" id="comname" size="15" value="<?php echo $name;?>" readonly>
                                    <input name="comid" type="hidden" id="comid"  value="<?php echo $idd;?>" >
                                   
                                 </label></td>
                               </tr>
                               <tr>
                                 <td height="30" align="left" valign="middle" class="formtxt">&nbsp;</td>
                                 <td height="30" align="left" valign="middle" class="formtxt">Vendor Name</td>
                                 <td height="30" align="left" valign="middle"><label>
                <select name="agvendor" id="agvendor" >
                <option value="select" selected>-[select]-</option>
					<?php
						$qry="select * from t_vendor_details";
						$sql=mysql_query($qry);
							while($rows=mysql_fetch_array($sql))
							{
							$name=$rows['f_vendor'];
							$id=$rows['f_vendor_id'];
							echo "<option value='$id'>$name</option>";												
							}
                    ?>
                </select>
                <input name="vehid" type="hidden" id="vehid" size="7" value="<?php echo $_POST['agvendor'];?>">
                                 </label></td>
                               </tr>
                               <tr>
                                 <td width="12%" height="30" align="left" valign="middle"><label></label></td>
                                 <td width="46%" height="30" align="left" valign="middle"><span class="formtxt">Rate By</span></td>
                                 <td width="42%" height="30" align="left" valign="middle"><label>
                                 <select name="rateag" id="rateag" onChange="agree();">
                                   <option value="Zone">Zone</option>
                                   <option value="Special">Special</option>
							     </select>
                                 <input name="rehid" type="hidden" id="rehid" size="7" value="<?php echo $_POST['rateag'];?>">
                                 </label></td>
                               </tr>
                               <tr>
                                 <td height="5" colspan="3" align="center" valign="middle">&nbsp;</td>
                               </tr>
                               <tr>
                                 <td height="30" colspan="3" align="center" valign="middle"><label>
                                   <input type="submit" name="agshow" id="agshow" value="show">
                                 </label></td>
                                 <td height="30" colspan="3" align="center" valign="middle"><label>
                                   <input type="submit" name="addall" id="addall" value="AddAll">
                                 </label></td>
                               </tr>
                               <tr>
                                 <td height="67" colspan="3" align="center" valign="middle">
                                 
                                 <?php 
								 
						///////////////////Addall/////////////////////		 
								 
								 if(isset($_POST['addall'] ))
								 {
								 	$vid=$_POST['comname'];
									$custid=$_POST['comid'];
                                    $cuid=$_POST['agvendor'];
									$cid=$_POST['rehid'];
									if($cid=="Special")
								     {
									     $sqlall="select * from  t_rate_details where f_venid='$cuid' AND f_rateby='$cid'";
                                         $all=mysql_query($sqlall);
                                         while($result=mysql_fetch_array($all))
									     {
										 $raid=$result['f_rateid'];
										 $conqry="select * from t_country where f_rateid='$raid'";
                                         $conq=mysql_query($conqry);
										 while($connum=mysql_fetch_array($conq))
										 {
										      $ccid=$connum['f_counid'];
										 $connum['f_country'];
										$sqry="select f_packtyp,f_weight,f_rate from t_country_price where f_con_id='$ccid' and (f_packtyp,f_weight) not in (select f_packtyp,f_weight from t_agree_conprice where f_conid=(select f_agcid from t_agrecon_details where f_com_name='$custid' and f_ven_nam='$cuid' and f_con_nam='$ccid'))";
				                         $srk=mysql_query($sqry);
				                         $rws=mysql_num_rows($srk);
				                         $i=1; 
										 while($rw=mysql_fetch_array($srk))
										 {
										 
										
                                         $price= $rw['f_cpriceid'];
                                         $pack=$rw['f_packtyp'];
                                         $weight=$rw['f_weight'];
                                         $rate=$rw['f_rate'];
                                         $records=$rws;
									    $qr1="select * from t_agrecon_details where f_con_nam ='$ccid' and f_com_name='$cuid'";
									    $qrw=mysql_query($qr1);
									    $rs=mysql_num_rows($qrw);
									     if($rs<=0)
									   {
								
										$weqry="select * from t_idgen where f_name='t_agrecon_details'";
										$weqr=mysql_query($weqry);
										$werow=mysql_fetch_array($weqr);
										$weid=$werow['f_id'];	
										$wewid=$weid+1;			 
										
									    $wesql="insert into t_agrecon_details values('$wewid','$custid','$cuid','$ccid')";
										$weitem=mysql_query($wesql) or die(mysql_error());
										if($weitem)
										{   $update="update t_idgen set f_id='$wewid' where f_name ='t_agrecon_details'";
											mysql_query($update);	
											$res="Record inserted Successfully...";
											
											
											
											$addrow=isset($records)?$records:'';	
											
											for($i=1;$i<=$addrow;$i++)
											
											{
												$agqry="select * from t_idgen where f_name ='t_agree_conprice'";
												$agqr=mysql_query($agqry);
												$agrow=mysql_fetch_array($agqr);
												$agid=$agrow['f_id'];	
												$agwid=$agid+1;	
												
												$upsql="insert into t_agree_conprice values('$agwid','$wewid','$pack','$weight','$rate')";
												$upitem=mysql_query($upsql) or die(mysql_error());
												
													if($upitem)
													{
													$up="update t_idgen set f_id='$agwid' where f_name ='t_agree_conprice'";
													mysql_query($up);
													}
											}
										}
									}
									else
									{
									 $qr1="select * from t_agrecon_details where f_con_nam ='$cid' and f_com_name='$vid'";
									 $qrw=mysql_query($qr1);
									 $agrw=mysql_fetch_array($qrw);
									  $gid=$agrw['f_agcid'];
									
										  
									 $addrow=isset($_POST[$rows])?$_POST[$rows]:'';	
											
											for($i=1;$i<=$addrow;$i++)
											
											{
												$agqry="select * from t_idgen where f_name ='t_agree_conprice'";
												$agqr=mysql_query($agqry);
												$agrow=mysql_fetch_array($agqr);
												$agid=$agrow['f_id'];	
												$agwid=$agid+1;	
												
												$upsql="insert into t_agree_conprice values('$agwid','$gid','$pack','$weight','$rate')";
												$upitem=mysql_query($upsql) or die(mysql_error());
												
													if($upitem)
													{
													mysql_query("update t_idgen set f_id='$agwid' where f_name ='t_agree_conprice'");
													}
											}
									}
									

										 
										 
										 }
										 
										 
										 
										 }
										 
									  }
									}				 
								 }
					   ////////////////////addAllEnd///////////////////
								 ?>
                                 
                                 
                                 
                                 <?php 
								 if(isset($_REQUEST['agshow']))
								    { 
									
									    $vend=$_REQUEST['agvendor'];
										$fl=$_REQUEST['fuelch'];
								        $rby=$_REQUEST['rateag'];
								 
								      if($rby=="Zone")
									   {
									    
									      $raqry="select * from  t_rate_details where f_venid='$vend' AND f_rateby='$rby'";
                                         $raq=mysql_query($raqry);
                                         $rarw=mysql_fetch_array($raq);
										 $raid=$rarw['f_rateid'];
										
										 
										 $zoqry="select * from  t_zone_details where f_rateid='$raid'";
                                         $zoq=mysql_query($zoqry);
										 $zonum=mysql_num_rows($zoq);
										 if($zonum>0)
										 {
								 ?>
                                 <table width="280" border="0" cellpadding="0" cellspacing="0" bordercolor="#0000FF" id="wet">
                                   <tr>
                                     <td width="62" height="30" class="tttxp">Sl no </td>
                                     <td width="123" class="tttxp">Zone</td>
                                     <td colspan="2" class="tttxp">price</td>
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
                                  <td width="47" height="35" align="center" valign="middle"><a href="#"><img src="images/new_ico/add.jpg" width="15" height="15" border="0" onClick="MM_openBrWindow('admin_agree_price.php?id=<?php echo $_REQUEST['agvendor'];?> && id2=<?php echo $zoname;?> && id3=<?php echo $idd;?>','Agreement','width=700,height=600', scrollbars=yes)" title="add" ></a></td>
                                     <td width="47" height="35" align="center" valign="middle"><a href="#"><img src="images/new_ico/edit.jpg" width="15" height="15" border="0" onClick="MM_openBrWindow('agree_rate_modify.php?id=<?php echo $_REQUEST['agvendor'];?> && id2=<?php echo $zoname;?> && id3=<?php echo $idd;?>','RateModify','width=700,height=600',scrollbars=yes)"></a></td>
                                     <td width="1" height="35" align="center" valign="middle"></td>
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
                                 <td height="10" colspan="2" align="left" valign="middle">&nbsp;</td>  
								 <td height="10" align="right" valign="middle">&nbsp;</td>
                               </tr>
                               <tr>
                                 <td height="30" colspan="3" align="center" valign="middle">
                                 <?php 
								 if($rby=="Special")
								     {
									     $raqry="select * from  t_rate_details where f_venid='$vend' AND f_rateby='$rby'";
                                         $raq=mysql_query($raqry);
                                         $rarw=mysql_fetch_array($raq);
										 $raid=$rarw['f_rateid'];
										
										 
										 $coqry="select * from t_country where f_rateid='$raid'";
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
                                   </tr>
                                   <tr>
                                   <?php 
                                        $j=1;
                                        while($corw=mysql_fetch_array($coq))
										{ //echo "hi";
										     $coname=$corw['f_country'];
											 $coid=$corw['f_counid'];
                                        
                                        ?>
                                     <td height="35" align="center" valign="middle"><?php echo $j;?></td>
                                     <td height="35" align="left" valign="middle"><?php echo $coname;?>
                                     <label>                                     </label></td>
                                     <td width="16%" height="35" align="center" valign="middle"><a href="#"><img src="images/new_ico/add.jpg" width="15" height="15" border="0" onClick="MM_openBrWindow('agree_country_price.php?id=<?php echo $idd; ?> && id2=<?php echo $_REQUEST['agvendor'];?> && id3=<?php echo $coid;?> ','Rateentry','width=650,height=800,scrollbars=yes')" title="add"></a></td>
                                     <td width="16%" height="35" align="center" valign="middle"><img src="images/new_ico/edit.jpg" width="15" height="15" border="0" onClick="MM_openBrWindow('agree_coun_price_edit.php?id=<?php echo $idd; ?> && id2=<?php echo $_REQUEST['agvendor'];?>&& id3=<?php echo $coid;?>','CountryRate','width=650,height=800,scrollbars=yes')" ></td>
                                   </tr>
                                    <?php 
									     $j++;
									 }
									 ?>
                                 </table>
                                 <?php 
								     }
									 }
								 }
								 ?>                                 </td>
                               </tr>
                               <tr>
                                 <td height="30" colspan="3" align="center" valign="middle"><?php echo $res;?></td>
                               </tr>
                               <tr>
                                 <td height="30" colspan="3" align="center" valign="middle"><label></label></td>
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
