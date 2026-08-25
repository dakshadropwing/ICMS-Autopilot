<?php
include("session_making.php");
 include("vendor_action.php");	
 include("../connection.php");
?>
<link href="stylesheet.css" rel="stylesheet" type="text/css" />
<link href="stylesheet1.css" rel="stylesheet" type="text/css" />
<link href="styles.css" rel="stylesheet" type="text/css" />
<script language="javascript">
function checkven()
{
valid=document.vendorForm;
 if(valid.vname.value=="")
 {
	  alert("please enter vendor name");
	   valid.vname.focus(); 
	   return false;	
 } 
 
 
 var str4=valid.fcharge.value;
	str4=str4.toString();
    if(valid.fcharge.value=="") 
	{ 
	 alert("Please enter charge");
	valid.fcharge.focus();
	 return false;	
	}
    else if(isNaN(str4))
	{ 
	alert("fuel must be in number");
	 valid.fcharge.focus(); 
	 return false;	
	}
 }
 </script>
 <script type="text/javascript">
function toggleField(val) {

var a = document.getElementById('nvend');
(val == "other")?  a.style.display = 'block' : a.style.display = 'none';

}
</script>
<script language="javascript" src="vendor_select.js"></script>
<script type="text/javascript" language="javascript">
 var counrow=2;
function counaddingfun()
{		
	//alert("sorrry");
	var newRow=document.getElementById("mmtcountry").insertRow(counrow);
	var oCell=newRow.insertCell(0);
	oCell.setAttribute("align","center");
	var textNode=document.createTextNode(counrow);
	oCell.appendChild(textNode);
	oCell=newRow.insertCell(1);
	oCell.innerHTML="<input type='text' name='coun_"+counrow+"'>";
	document.vendorForm.counaddrow.value=counrow;
	counrow++;
	
}
</script>
<script type="text/javascript" language="javascript">
 var zonerow=2;
function zoneaddingfun()
{		
	//alert("sorrry");
	
	var newRow=document.getElementById("mmtzone").insertRow(zonerow);
	var oCell=newRow.insertCell(0);
	oCell.setAttribute("align","center");
	var textNode=document.createTextNode(zonerow);
	oCell.appendChild(textNode);
	oCell=newRow.insertCell(1);
	oCell.innerHTML="<select name='zone_"+zonerow+"'><option>-[select]-</option><option value='A'>A</option><option value='B'>B</option><option value='C'>C</option><option value='D'>D</option><option value='E'>E</option><option value='F'>F</option><option value='G'>G</option><option value='H'>H</option><option value='I'>I</option><option value='J'>J</option><option value='K'>K</option><option value='L'>L</option><option value='M'>M</option></select>";
	document.vendorForm.zoneaddrow.value=zonerow;
	
	zonerow++;
}
</script>
<script type="text/javascript">
function zonestp()
{
//alert("error");

zone = document.getElementById("pricedet").value;
//alert(zone);
document.getElementById("zonehid").value = zone;

fch = document.getElementById("fcharge").value;
//alert(fch);
document.getElementById("fuelhid").value = fch;


ven = document.getElementById("vname").value;
//alert(fch);
document.getElementById("venhid").value = ven;

nven = document.getElementById("nvend").value;
//alert(fch);
document.getElementById("nvenhid").value = nven;

}


function origin()
{
//alert("error");

zone1 = document.getElementById("zonehid").value;
//alert(zone1);
document.getElementById("pricedet").value = zone1;

fch1 = document.getElementById("fuelhid").value;
//alert(fch1);
document.getElementById("fcharge").value = fch1;

ven1 = document.getElementById("venhid").value;
//alert(fch1);
document.getElementById("vname").value = ven1;

nven1 = document.getElementById("nvenhid").value;
//alert(fch1);
document.getElementById("nvend").value = nven1;


}
</script>

<style type="text/css">
<!--
.style1 {color: #000000}
-->
</style>
<body onLoad="origin();">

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
        <td width="846" align="center" valign="middle" class="tbtopbg"><span class="tttxt">Vendor Details</span></td>
        <td width="27" align="left" valign="top" class="tbtoprit">&nbsp;</td>
      </tr>
      <tr>
        <td align="left" valign="top" class="tblftbg">&nbsp;</td>
        <td align="center" valign="middle" bgcolor="#F2FAFD">
        <form id="vendorForm" name="vendorForm" method="post" action="">
        
        
                       <table width="449" height="250" border="0" cellpadding="0" cellspacing="0">
                         <tr>
                           <td width="97" height="30" align="left" valign="middle" class="formtxt">&nbsp;</td>
                           <td width="143" height="30" align="left" valign="middle" class="formtxt">Vendor Name</td>
                           <td width="91" height="30" align="left" valign="middle"><label>
                           <select name="vname" id="vname" onChange="toggleField(this.value)" >
                             <option value="select" selected>-[select]-</option>
                             <?php
												$qry="select * from t_vendor_details";
												$sql=mysql_query($qry);
												while($rows=mysql_fetch_array($sql))
												{
												$name=$rows['f_vendor'];
												$id=$rows['f_vendor_id'];
												
                                            ?>                                            
                             
                             <option value="<?php echo $rows['f_vendor_id'];?>" <?php echo ($rows['f_vendor_id']==$_POST['vname'])?'selected':'';?>><?php echo $name; ?></option>
                             <?php
							                   } 
							 ?>
                             <option value="other">-[other]-</option>
                           </select>
                           </label></td>
                           <td width="118" align="left" valign="middle"><label>
                             <input name="nvend" type="text" id="nvend" size="9" style="display:none;" />
                             <input name="venhid" type="hidden" id="venhid" size="7" value="<?php echo $_POST['vname'];?>">
                             <input name="nvenhid" type="hidden" id="nvenhid" size="8" value="<?php echo $_POST['nvend'];?>">
                           </label></td>
                         </tr>
                         <tr>
                           <td height="30" align="left" valign="middle" class="formtxt">&nbsp;</td>
                           <td height="30" align="left" valign="middle" class="formtxt">Fuel Charge</td>
                           <td height="30" align="left" valign="middle"><label>
                             <input name="fcharge" type="text" id="fcharge" size="9"  onclick="selectfuel();"/>
                           </label></td>
                           <td height="30" align="left" valign="middle"><label>
                             <input name="fuelhid" type="hidden" id="fuelhid" size="9" value="<?php echo $_POST['fcharge'];?>">
                           </label></td>
                         </tr>
                         <tr>
                           <td height="30" align="left" valign="middle" class="formtxt">&nbsp;</td>
                           <td height="30" align="left" valign="middle" class="formtxt">Rate By</td>
                           <td height="30" align="left" valign="middle"><label>
                               <select name="pricedet" id="pricedet" onChange="zonestp();">
                               <option>-[select]-</option>
                               <option value="Zone" selected>Zone</option>
                               <option value="Special">Special</option>
                             </select>
                           </label></td>
                           <td height="30" align="left" valign="middle"><label>
                             
                           </label><input name="zonehid" type="hidden" id="zonehid" size="9" value="<?php echo $_POST['pricedet'];?>"></td>
                         </tr>
                         <tr>
                           <td height="10" align="center" valign="middle" class="formtxt">&nbsp;</td>
                           <td height="10" colspan="2" align="center" valign="middle" class="formtxt">&nbsp;</td>
                           <td height="10" align="center" valign="middle" class="formtxt">&nbsp;</td>
                         </tr>
                         <tr>
                           <td height="30" align="center" valign="middle" class="formtxt">&nbsp;</td>
                           <td height="30" colspan="2" align="center" valign="middle" class="formtxt">
                           <input type="submit" name="vendor_submit" id="vendor_submit" value="Show"/></td>
                           <td height="30" align="center" valign="middle" class="formtxt">&nbsp;</td>
                         </tr>
                         <tr>
                           <td height="30" colspan="4" align="center" valign="middle" class="formtxt">
                           <?php 
						   if(isset($_REQUEST['vendor_submit']))
						   {
						      $rateby=$_REQUEST['pricedet'];
							 
						     if($rateby=="Zone")
							 {
						   ?>
                           <table width="46%" border="0" cellspacing="0" cellpadding="0" id="mmtzone">
                        
                             <tr>
                               <td width="26%" align="center" valign="middle"><span class="tttxp">Sl.No</span></td>
                               <td width="39%" height="30" align="center" valign="middle"><span class="tttxp">Zone Name</span></td>
                               <td width="35%" height="30" align="center" valign="middle"><input type="hidden" name="zoneaddrow" id="zoneaddrow" value="1">
                               <input type="button" name="addzone" id="addzone" value="Add" onClick="zoneaddingfun()" /></td>
                             </tr>
                             <tr>
                               <td align="center" valign="middle">1</td>
                               <td height="30" align="center" valign="middle">
                               <select name="zone_1" id="zone_1">
                                 <option>-[select]-</option>
                                 <option value="A">A</option>
                                 <option value="B">B</option>
                                 <option value="C">C</option>
                                 <option value="D">D</option>
                                 <option value="E">E</option>
                                 <option value="F">F</option>
                                 <option value="G">G</option>
                                 <option value="H">H</option>
                                 <option value="I">I</option>
                                 <option value="J">J</option>
                                 <option value="K">K</option>
                                 <option value="L">L</option>
                                 <option value="M">M</option>
                               </select>                               </td>
                               <td height="30" align="center" valign="middle">&nbsp;</td>
                             </tr>
                             <tr>
                               <td height="5" colspan="3" align="center" valign="middle">&nbsp;</td>
                             </tr>
                             <tr>
                               <td height="30" colspan="3" align="center" valign="middle"><label>
                                 <input type="submit" name="zonesubmit" id="zonesubmit" value="Submit">
                               </label></td>
                             </tr>
                           </table>
                           <?php 
						      }
						   ?>                           </td>
                         </tr>
                         <tr>
                           <td height="10" colspan="4" align="center" valign="middle" class="formtxt">&nbsp;</td>
                         </tr>
                         <tr>
                           <td height="30" colspan="4" align="center" valign="middle" class="formtxt">
                           <?php 
						   if($rateby=='Special')
							 {
						   ?>
                           <table width="61%" height="111" border="0" cellpadding="0" cellspacing="0" id="mmtcountry">
                             <tr>
                               <td width="27%" align="center" valign="middle" class="tttxp">Sl.No</td>
                               <td width="53%" align="left" valign="middle" class="tttxp">Country name</td>
                               <td width="20%" align="right" valign="top"><input type="hidden" name="counaddrow" id="counaddrow" value="1">
                               <input type="button" name="addcoun" id="addcoun" value="Add" onClick="counaddingfun()" /></td>
                             </tr>
                             <tr>
                               <td align="center"><span class="style1">1</span></td>
                               <td align="center" valign="middle"><input type="text" name="coun_1" id="coun_1" /></td>
                               <td height="22">&nbsp;</td>
                             </tr>
                             <tr>
                               <td height="5" colspan="3" align="center">&nbsp;</td>
                             </tr>
                             <tr>
                               <td height="30" colspan="3" align="center"><label>
                                 <input type="submit" name="countrysubmit" id="countrysubmit" value="Submit">
                               </label></td>
                             </tr>
                           </table>
                           <?php
						  } 
						   }
						   ?></td>
                         </tr>
                         <tr>
                           <td height="30" colspan="4" align="center" valign="middle"><label></label></td>
                         </tr>
              </table>
            </form>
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
